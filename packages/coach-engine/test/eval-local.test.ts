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
import { CoachSession, chooseSwitch, type RequestPokemonLike } from '../src/index';
import { estimateDamage } from '@coach/damage-engine';
import { getMove } from '@coach/data';
import type { BattleState } from '@coach/battle-state';

const URL_ = process.env.COACH_EVAL_URL;
const GAMES = Number(process.env.COACH_EVAL_GAMES ?? 40);
/** Oponente base: `default` (trivial) ou `greedy` (maior dano esperado pelo motor). */
const OPPONENT = (process.env.COACH_EVAL_OPPONENT ?? 'default') as 'default' | 'greedy';
/** Variante do modelo de resposta do coach: worst (padrão) | average | none. */
const VARIANT = (process.env.COACH_EVAL_VARIANT ?? 'worst') as 'worst' | 'average' | 'none';
/** Etapa: 'tune' (ajuste) ou 'validate' (validação, partidas novas). */
const STAGE = process.env.COACH_EVAL_STAGE ?? 'tune';
/** Etiqueta da versão do motor (ex.: 'sw' = com trocas voluntárias). Não sobrescreve resultados antigos. */
const TAG = process.env.COACH_EVAL_TAG ?? '';
/** Trocas voluntárias do coach (padrão: desligado). */
const SWITCHES = process.env.COACH_EVAL_SWITCHES === '1';
const GEN = 9 as const;

interface RequestMoveLike { move: string; disabled?: boolean }

/**
 * Baseline greedy: escolhe o golpe ofensivo utilizável com maior dano médio esperado
 * (motor de dano do projeto), contra o Pokémon ativo do adversário observado.
 * Não usa busca nem prior. Se não souber calcular, cai no `default`.
 */
function greedyChoice(state: BattleState, ourSide: 'p1' | 'p2', moves: RequestMoveLike[]): string {
  const side = state.sides[ourSide];
  const other = state.sides[ourSide === 'p1' ? 'p2' : 'p1'];
  const ours = side?.team[Object.values(side.active)[0] ?? -1];
  const theirs = other?.team[Object.values(other.active)[0] ?? -1];
  if (!ours?.species.value || !theirs?.species.value) return 'default';
  let best: { idx: number; score: number } | null = null;
  moves.forEach((m, idx) => {
    if (m.disabled) return;
    const info = getMove(GEN, m.move);
    if (!info || info.category === 'Status') return;
    try {
      const d = estimateDamage(
        GEN,
        { species: ours.species.value!, level: ours.level.value ?? 50 },
        { species: theirs.species.value!, level: theirs.level.value ?? 50 },
        m.move,
      );
      const acc = info.accuracy === true ? 1 : info.accuracy / 100;
      const score = ((d.minPercent + d.maxPercent) / 200) * acc;
      if (!best || score > best.score) best = { idx, score };
    } catch {
      /* golpe que o motor não calcula: ignorado */
    }
  });
  return best ? `move ${(best as { idx: number }).idx + 1}` : 'default';
}

interface GameResult {
  game: number;
  winner: 'coach' | 'base' | 'empate' | 'indefinido';
  turns: number;
  coachSuggested: number;
  coachSwitches: number;
  coachVoluntarySwitches: number;
  coachFallbackDefault: number;
}

function playOne(game: number): Promise<GameResult> {
  return new Promise((resolve_, reject) => {
    const session = new CoachSession({ opponent: VARIANT, voluntarySwitches: SWITCHES });
    const sessionB = new CoachSession(); // só para ler o estado quando B é greedy
    let suggested = 0;
    let switches = 0;
    let voluntary = 0;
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
      resolve_({ game, winner, turns: session.battleState.turn, coachSuggested: suggested, coachSwitches: switches, coachVoluntarySwitches: voluntary, coachFallbackDefault: fallback });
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
              if (advice && advice.status === 'switch') {
                choice = `switch ${advice.slot}`;
                switches++;
                if (advice.basis === 'busca de um turno') voluntary++;
              } else if (advice && advice.status === 'suggested') {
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
          // Jogador base: `default`, ou greedy (maior dano esperado).
          if (OPPONENT === 'greedy') sessionB.feed(line);
          if (line.startsWith('|request|')) {
            let wait = false;
            let reqJson: { wait?: boolean; forceSwitch?: boolean[]; side?: { pokemon?: RequestPokemonLike[] }; active?: Array<{ moves: RequestMoveLike[] }> } = {};
            try {
              reqJson = JSON.parse(line.slice('|request|'.length) || '{}');
              wait = reqJson.wait === true;
            } catch {
              wait = false;
            }
            if (!wait) {
              let choice = 'default';
              if (OPPONENT === 'greedy') {
                if (reqJson.forceSwitch?.some(Boolean)) {
                  // Mesma regra de troca do coach: isola o efeito da busca de movimentos.
                  const pick = chooseSwitch(sessionB.battleState, 'p2', reqJson.side?.pokemon ?? []);
                  choice = pick ? `switch ${pick.slot}` : 'default';
                } else if (reqJson.active) {
                  choice = greedyChoice(sessionB.battleState, 'p2', reqJson.active[0]!.moves);
                }
              }
              sock.send(`${room}|/choose ${choice}`);
            }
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
      // Oponente escolhido por COACH_EVAL_OPPONENT (default | greedy).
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
        switchesFollowed: results.reduce((s, r) => s + r.coachSwitches, 0),
        voluntarySwitchesFollowed: results.reduce((s, r) => s + r.coachVoluntarySwitches, 0),
        fallbackToDefault: results.reduce((s, r) => s + r.coachFallbackDefault, 0),
        results,
      };
      const file = `coach-eval-${OPPONENT}-${VARIANT}-${STAGE}${TAG ? `-${TAG}` : ''}.json`;
      writeFileSync(resolve(__dirname, '../../../docs/evidence', file), JSON.stringify({ opponent: OPPONENT, variant: VARIANT, stage: STAGE, tag: TAG, ...summary }, null, 2) + '\n');
      console.log('EVAL', JSON.stringify({ opponent: OPPONENT, variant: VARIANT, stage: STAGE, tag: TAG, switchesFollowed: summary.switchesFollowed, voluntary: summary.voluntarySwitchesFollowed, games: summary.games, decided: summary.decided, wins, rate: summary.coachWinRate, ci: [lo.toFixed(3), hi.toFixed(3)] }));
      expect(results.length).toBe(GAMES);
    },
    1_800_000,
  );
});
