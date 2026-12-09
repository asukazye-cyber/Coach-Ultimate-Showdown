/**
 * Adaptador do simulador oficial (@pkmn/sim, MIT) para batalhas offline.
 *
 * Uso: partidas sintéticas reproduzíveis (seed fixa) para testes, fixtures
 * e, futuramente, Simulation Lab. Os logs gerados são SINTÉTICOS e devem ser
 * rotulados como tal; não são replays de jogadores reais.
 *
 * Limitação atual: somente singles, times explícitos (sem geração aleatória).
 */
import { BattleStreams, Teams } from '@pkmn/sim';

export type Seed = [number, number, number, number];
export type WinnerSide = 'p1' | 'p2' | 'tie';

export interface SyntheticBattleOptions {
  formatid?: string;
  seed: Seed;
  /** Time em formato de exportação do Showdown. */
  p1Team: string;
  p2Team: string;
  /** Limite de segurança contra batalhas que não terminam. */
  maxTurns?: number;
}

export interface SyntheticBattleResult {
  /** Log de protocolo do omnisciente, incluindo linhas `|t:|`. */
  log: string;
  winner: WinnerSide;
  turns: number;
  /** Número de decisões enviadas pela política. */
  decisions: number;
}

/** PRNG mulberry32: determinístico a partir de um inteiro de 32 bits. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Converte texto de exportação no formato compactado aceito pelo simulador. */
export function packTeam(exportText: string): string {
  const team = Teams.import(exportText);
  if (!team || team.length === 0) {
    throw new Error('Time inválido: não foi possível importar o texto de exportação.');
  }
  return Teams.pack(team);
}

interface RequestPokemon {
  condition: string;
  active: boolean;
}

interface Request {
  teamPreview?: boolean;
  wait?: boolean;
  forceSwitch?: boolean[];
  active?: { moves: { move: string; disabled?: boolean | string }[] }[];
  side: { pokemon: RequestPokemon[] };
}

const isFainted = (p: RequestPokemon): boolean => p.condition.endsWith('fnt');

/**
 * Escolhe uma decisão legal a partir de um `|request|`.
 * Retorna null quando o lado não precisa decidir agora.
 */
export function chooseFromRequest(request: Request, rng: () => number): string | null {
  const pokemon = request.side.pokemon;
  if (request.teamPreview) {
    const order = pokemon.map((_, i) => i + 1).join('');
    return `team ${order}`;
  }
  if (request.wait) return null;
  if (request.forceSwitch) {
    const choices: string[] = [];
    const used = new Set<number>();
    for (const needed of request.forceSwitch) {
      if (!needed) continue;
      const options = pokemon
        .map((p, i) => ({ p, i }))
        .filter(({ p, i }) => !p.active && !isFainted(p) && !used.has(i));
      const pick = options[Math.floor(rng() * options.length)];
      if (!pick) return 'default';
      used.add(pick.i);
      choices.push(`switch ${pick.i + 1}`);
    }
    return choices.join(', ');
  }
  if (request.active) {
    if (request.active.length !== 1) {
      throw new Error('Somente batalhas singles são suportadas nesta versão.');
    }
    const moves = request.active[0]!.moves
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => !m.disabled);
    if (moves.length === 0) return 'move 1';
    const pick = moves[Math.floor(rng() * moves.length)]!;
    return `move ${pick.i + 1}`;
  }
  return 'default';
}

/**
 * Executa uma batalha singles completa entre duas políticas aleatórias
 * determinísticas (a partir de `seed`). Lança erro se a batalha não terminar
 * dentro de `maxTurns`; nunca retorna resultado parcial silenciosamente.
 */
export async function runSyntheticBattle(
  options: SyntheticBattleOptions,
): Promise<SyntheticBattleResult> {
  const formatid = options.formatid ?? 'gen9customgame';
  const maxTurns = options.maxTurns ?? 300;
  const p1 = packTeam(options.p1Team);
  const p2 = packTeam(options.p2Team);

  const stream = new BattleStreams.BattleStream();
  const players = BattleStreams.getPlayerStreams(stream);
  const rng1 = mulberry32(options.seed[0] ^ 0x1111);
  const rng2 = mulberry32(options.seed[1] ^ 0x2222);

  let log = '';
  let decisions = 0;
  let turns = 0;

  const omniscientDone = new Promise<WinnerSide>((resolve, reject) => {
    (async () => {
      try {
        for await (const chunk of players.omniscient) {
          log += chunk;
          for (const line of chunk.split('\n')) {
            if (line.startsWith('|turn|')) {
              turns = Number(line.slice(6));
              if (turns > maxTurns) {
                reject(new Error(`Batalha excedeu ${maxTurns} turnos sem terminar.`));
                return;
              }
            }
            if (line === '|win|' || line.startsWith('|win|')) {
              // O vencedor é o nome do jogador; resolvido abaixo pelo log.
              resolve(winnerFromLog(log));
              return;
            }
            if (line === '|tie|') {
              resolve('tie');
              return;
            }
          }
        }
        reject(new Error('Stream omnisciente encerrado antes do fim da batalha.'));
      } catch (err) {
        reject(err);
      }
    })();
  });

  const drive = (reader: AsyncIterable<string>, side: 'p1' | 'p2', rng: () => number) =>
    (async () => {
      for await (const chunk of reader) {
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('|request|')) continue;
          const request = JSON.parse(line.slice('|request|'.length)) as Request;
          const choice = chooseFromRequest(request, rng);
          if (choice !== null) {
            decisions++;
            void stream.write(`>${side} ${choice}`);
          }
        }
      }
    })();

  void drive(players.p1, 'p1', rng1);
  void drive(players.p2, 'p2', rng2);

  void stream.write(
    `>start ${JSON.stringify({ formatid, seed: options.seed })}`,
  );
  void stream.write(`>player p1 ${JSON.stringify({ name: 'P1', team: p1 })}`);
  void stream.write(`>player p2 ${JSON.stringify({ name: 'P2', team: p2 })}`);

  const winner = await omniscientDone;
  return { log, winner, turns, decisions };
}

/** Extrai o lado vencedor a partir do nome informado em `|player|`. */
function winnerFromLog(log: string): WinnerSide {
  const winLine = log.split('\n').find((l) => l.startsWith('|win|'));
  const name = winLine ? winLine.slice('|win|'.length) : '';
  const p1 = /\|player\|p1\|([^|]*)/.exec(log)?.[1];
  const p2 = /\|player\|p2\|([^|]*)/.exec(log)?.[1];
  if (name === p1) return 'p1';
  if (name === p2) return 'p2';
  throw new Error(`Vencedor "${name}" não corresponde a nenhum jogador.`);
}
