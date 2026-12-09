/**
 * Integração ponta a ponta no servidor Pokémon Showdown LOCAL:
 *   conector (espectador) → parser → estado de batalha.
 *
 * Dois clientes de TESTE disputam a partida e o ShowdownConnector observa a
 * sala como espectador. Recusa-se a rodar fora de localhost: não pode ser
 * apontado para ladder pública. Ativação: SHOWDOWN_TEST_URL apontando para
 * ws://127.0.0.1:PORTA/showdown/websocket.
 */
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { parseLog } from '@coach/battle-parser';
import { buildBattleState } from '@coach/battle-state';
import { ShowdownConnector, type ServerMessage } from '../src/index';

const URL_ = process.env.SHOWDOWN_TEST_URL;

function assertLocal(url: string): void {
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`Este teste só roda em localhost. Host recusado: ${host}`);
  }
}

/** Cliente de teste que joga aleatoriamente (somente servidor local). */
function testBot(name: string, onRoom: (room: string) => void): { ws: WebSocket; lines: ServerMessage[] } {
  const ws = new WebSocket(URL_!);
  const lines: ServerMessage[] = [];
  ws.on('open', () => setTimeout(() => ws.send(`|/trn ${name}`), 200));
  ws.on('message', (data) => {
    let room: string | null = null;
    for (const raw of data.toString().split('\n')) {
      if (raw.startsWith('>')) {
        room = raw.slice(1);
        if (room.startsWith('battle-')) onRoom(room);
        continue;
      }
      if (!raw) continue;
      lines.push({ room, line: raw });
      if (room?.startsWith('battle-') && raw.startsWith('|request|')) {
        const req = JSON.parse(raw.slice('|request|'.length)) as {
          wait?: boolean;
          teamPreview?: boolean;
          forceSwitch?: boolean[];
          active?: { moves: { disabled?: boolean }[] }[];
          side: { pokemon: { active: boolean; condition: string }[] };
        };
        if (req.wait) continue;
        let choice = 'default';
        if (req.forceSwitch) {
          const i = req.side.pokemon.findIndex((p) => !p.active && !p.condition.endsWith('fnt'));
          choice = i >= 0 ? `switch ${i + 1}` : 'default';
        } else if (req.active) {
          const legal = req.active[0]!.moves.map((m, i) => ({ i, ok: !m.disabled })).filter((x) => x.ok);
          choice = legal.length ? `move ${legal[Math.floor(Math.random() * legal.length)]!.i + 1}` : 'move 1';
        }
        ws.send(`${room}|/choose ${choice}`);
      }
    }
  });
  return { ws, lines };
}

const waitFor = async (cond: () => boolean, ms: number, what: string): Promise<void> => {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error(`tempo esgotado aguardando: ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

describe.skipIf(!URL_)('batalha ao vivo observada pelo conector (servidor local)', () => {
  it('espectador acompanha a partida inteira; parser e estado chegam ao fim', async () => {
    assertLocal(URL_!);
    let room: string | undefined;
    const a = testBot('BotA', (r) => (room ??= r));
    const b = testBot('BotB', () => undefined);
    try {
      await waitFor(() => a.lines.some((m) => m.line.startsWith('|challstr|')), 10000, 'challstr');
      await waitFor(() => b.lines.some((m) => m.line.startsWith('|challstr|')), 10000, 'challstr B');
      await new Promise((r) => setTimeout(r, 300));
      a.ws.send('|/challenge BotB, gen9randombattle');
      await new Promise((r) => setTimeout(r, 300));
      b.ws.send('|/accept BotA');
      await waitFor(() => room !== undefined, 15000, 'sala da batalha');

      const spectator = new ShowdownConnector({ url: URL_! });
      const observed: ServerMessage[] = [];
      spectator.onMessage((m) => {
        if (m.room === room) observed.push(m);
      });
      await spectator.connect();
      spectator.join(room!);

      await waitFor(() => observed.some((m) => m.line.startsWith('|win|') || m.line === '|tie|'), 90000, 'fim da partida');
      spectator.close();

      const lines = observed.map((m) => m.line);
      const events = parseLog(lines.join('\n'));
      const state = buildBattleState(events);

      expect(observed.some((m) => m.line === '|turn|1')).toBe(true);
      expect(events.flatMap((e) => (e.type === 'unknown' ? [e.raw] : []))).toEqual([]);
      expect(state.ended).toBe(true);
      expect(['BotA', 'BotB']).toContain(state.winner.value);
      const turnsInLog = events.flatMap((e) => (e.type === 'turn' ? [e.turn] : []));
      expect(state.turn).toBe(Math.max(...turnsInLog));
      expect(state.sides.p1?.team.length).toBeGreaterThan(0);
      expect(state.sides.p2?.team.length).toBeGreaterThan(0);
    } finally {
      a.ws.close();
      b.ws.close();
    }
  }, 120000);
});
