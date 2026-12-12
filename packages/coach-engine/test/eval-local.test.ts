/**
 * AVALIAÇÃO OFFLINE (laboratório) no servidor LOCAL. Não é ladder, não conecta ao
 * Showdown público, e o coach NÃO envia nada: quem escolhe e envia no harness é o
 * próprio teste, que segue a sugestão do coach (BotA) contra um jogador base (BotB,
 * sempre `default`). Resultado gravado em docs/evidence/coach-eval-local.json.
 *
 * Ativo só com COACH_EVAL_URL, por exemplo:
 *   COACH_EVAL_URL=ws://localhost:8000/showdown/websocket COACH_EVAL_GAMES=40 npm test
 */
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CoachSession } from '../src/index';

const URL_ = process.env.COACH_EVAL_URL;
const GAMES = Number(process.env.COACH_EVAL_GAMES ?? 40);

interface GameResult {
  game: number;
  winner: 'coach' | 'base' | 'empate' | 'indefinido';
  turns: number;
  coachSuggested: number;
  coachFallbackDefault: number;
}

function playOne(game: number): Promise<GameResult> {
  return new Promise((resolve_, reject) => {
    const session = new CoachSession();
    let suggested = 0;
    let fallback = 0;
    let winner: GameResult['winner'] = 'indefinido';
    let loggedA = false;
    let loggedB = false;
    let challenged = false;
    let accepted = false;
    const a = new WebSocket(URL_!);
    const b = new WebSocket(URL_!);
    const done = (w: GameResult['winner']) => {
      winner = w;
      a.close();
      b.close();
      resolve_({ game, winner, turns: session.battleState.turn, coachSuggested: suggested, coachFallbackDefault: fallback });
    };
    const timer = setTimeout(() => done('indefinido'), 120_000);

    const handle = (who: 'A' | 'B', sock: WebSocket) => (data: WebSocket.RawData) => {
      let room = '';
      let lines = data.toString().split('\n');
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
        if (!room.startsWith('battle-')) continue;

        if (who === 'A') {
          const advice = session.feed(line);
          if (line.startsWith('|request|')) {
            let wait = false;
            let reqJson: { wait?: boolean; active?: Array<{ moves: Array<{ move: string }> }> } = {};
            try {
              reqJson = JSON.parse(line.slice('|request|'.length) || '{}');
              wait = reqJson.wait === true;
            } catch {
              wait = false;
            }
            if (!wait) {
              let choice = 'default';
              if (advice && advice.status === 'suggested') {
                const idx = reqJson.active?.[0]?.moves.findIndex((m) => m.move === advice.move) ?? -1;
                if (idx >= 0) {
                  choice = `move ${idx + 1}`;
                  suggested++;
                } else fallback++;
              } else fallback++;
              sock.send(`${room}|/choose ${choice}`);
            }
          }
          if (line.startsWith('|win|')) done(line.slice(5) === 'BotA' ? 'coach' : 'base');
          if (line === '|tie|') done('empate');
        } else {
          // Jogador base: sempre `default`.
          if (line.startsWith('|request|')) {
            let wait = false;
            try {
              wait = JSON.parse(line.slice('|request|'.length) || '{}').wait === true;
            } catch {
              wait = false;
            }
            if (!wait) sock.send(`${room}|/choose default`);
          }
          if (line.startsWith('|win|')) done(line.slice(5) === 'BotB' ? 'base' : 'coach');
        }
      }
    };
    a.on('message', handle('A', a));
    b.on('message', handle('B', b));
    a.once('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    b.once('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

/** Intervalo de Wilson (95%) para a proporção de vitórias do coach. */
function wilson(wins: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = wins / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

describe.skipIf(!URL_)('avaliação offline do coach (servidor local)', () => {
  it(
    'coach vs jogador base: taxa de vitória com intervalo de confiança',
    async () => {
      const results: GameResult[] = [];
      for (let g = 1; g <= GAMES; g++) results.push(await playOne(g));
      const decided = results.filter((r) => r.winner === 'coach' || r.winner === 'base');
      const wins = decided.filter((r) => r.winner === 'coach').length;
      const [lo, hi] = wilson(wins, decided.length);
      const summary = {
        source: 'servidor local pokemon-showdown@0.11.11, Random Battle gen9, sem ladder',
        games: results.length,
        decided: decided.length,
        coachWins: wins,
        baseWins: decided.length - wins,
        undecided: results.length - decided.length,
        coachWinRate: decided.length ? wins / decided.length : null,
        wilson95: [lo, hi],
        suggestionsFollowed: results.reduce((s, r) => s + r.coachSuggested, 0),
        fallbackToDefault: results.reduce((s, r) => s + r.coachFallbackDefault, 0),
        results,
      };
      writeFileSync(resolve(__dirname, '../../../docs/evidence/coach-eval-local.json'), JSON.stringify(summary, null, 2) + '\n');
      console.log('EVAL', JSON.stringify({ games: summary.games, decided: summary.decided, wins, rate: summary.coachWinRate, ci: [lo.toFixed(3), hi.toFixed(3)] }));
      expect(results.length).toBe(GAMES);
    },
    1_800_000,
  );
});
