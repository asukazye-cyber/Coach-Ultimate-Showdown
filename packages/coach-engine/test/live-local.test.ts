/**
 * Tempo real: o coach recebe, linha a linha, o que chega ao cliente do JOGADOR
 * (BotA) durante uma partida no servidor LOCAL. BotA é controlado pelo harness de
 * teste (`/choose default`); o coach apenas lê e sugere.
 *
 * Ativo só com SHOWDOWN_TEST_URL, por exemplo:
 *   SHOWDOWN_TEST_URL=ws://localhost:8000/showdown/websocket npm test
 */
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { CoachSession, type Advice } from '../src/index';

const URL_ = process.env.SHOWDOWN_TEST_URL;

function runLiveBattle(): Promise<{ session: CoachSession; ended: boolean }> {
  return new Promise((resolve, reject) => {
    const session = new CoachSession();
    let loggedA = false;
    let loggedB = false;
    let challenged = false;
    let accepted = false;
    let ended = false;
    const a = new WebSocket(URL_!);
    const b = new WebSocket(URL_!);
    const finish = () => {
      a.close();
      b.close();
      resolve({ session, ended });
    };
    const timeout = setTimeout(finish, 90_000);

    const onFrame = (who: 'A' | 'B', sock: WebSocket) => (data: WebSocket.RawData) => {
      const text = data.toString();
      let room = '';
      let lines = text.split('\n');
      if (lines[0]!.startsWith('>')) {
        room = lines[0]!.slice(1);
        lines = lines.slice(1);
      }
      for (const line of lines) {
        if (line.startsWith('|challstr|')) {
          sock.send(`|/trn Bot${who},0,`);
          continue;
        }
        if (line.startsWith('|updateuser|') && line.includes(`Bot${who}`)) {
          if (who === 'A') loggedA = true;
          else loggedB = true;
          if (loggedA && loggedB && !challenged) {
            challenged = true;
            setTimeout(() => a.send('|/challenge BotB, gen9randombattle'), 300);
          }
          continue;
        }
        if (who === 'B' && !accepted && /^\|pm\| ?BotA\| ?BotB\|\/challenge /.test(line)) {
          accepted = true;
          sock.send('|/accept BotA');
          continue;
        }
        if (room.startsWith('battle-')) {
          // Só o fluxo do jogador (A) alimenta o coach.
          if (who === 'A') session.feed(line);
          if (who === 'A' && (line.startsWith('|win|') || line === '|tie|')) {
            ended = true;
            clearTimeout(timeout);
            setTimeout(finish, 100);
          }
          // Os dois bots escolhem `default` (harness). O coach nunca envia nada.
          if (line.startsWith('|request|')) {
            let wait = false;
            try {
              wait = JSON.parse(line.slice('|request|'.length) || '{}').wait === true;
            } catch {
              wait = false;
            }
            if (!wait) sock.send(`${room}|/choose default`);
          }
        }
      }
    };
    a.on('message', onFrame('A', a));
    b.on('message', onFrame('B', b));
    a.once('error', reject);
    b.once('error', reject);
  });
}

describe.skipIf(!URL_)('Live Coach: partida real no servidor local', () => {
  it('recebe o fluxo ao vivo, sugere a cada decisão e a partida termina', async () => {
    const { session, ended } = await runLiveBattle();
    expect(ended).toBe(true);
    const advices = session.history as Advice[];
    const suggested = advices.filter((a) => a.status === 'suggested');
    expect(suggested.length).toBeGreaterThan(0);
    expect(session.battleState.ended).toBe(true);
    // Cada sugestão é uma jogada legal do próprio pedido (não inventada).
    for (const a of suggested) {
      if (a.status !== 'suggested') continue;
      expect(a.values[a.move]).toBeDefined();
      expect(Object.keys(a.values).length).toBeGreaterThan(0);
    }
  }, 120_000);
});
