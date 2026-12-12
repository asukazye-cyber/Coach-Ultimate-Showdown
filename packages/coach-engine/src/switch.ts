/**
 * Escolha de troca (heurística de 1 turno, NÃO é busca). Usada quando o servidor
 * exige troca (`forceSwitch`) e, no baseline, pelo oponente greedy da avaliação.
 *
 * Pontuação de cada Pokémon do próprio time (não desmaiado, não ativo):
 *   score = ataque · fração_de_HP − ameaça
 *   ataque = maior dano médio esperado, em % do HP do adversário ativo
 *   ameaça = maior dano médio esperado que o adversário causa a ele, em % do HP
 *            (golpes observados; se não houver, papéis do prior de conjuntos)
 * Limitações: 1 turno, sem Speed/prioridade, sem efeitos de golpes de status.
 */
import { estimateDamage, type Combatant } from '@coach/damage-engine';
import { getMove, randbatsPrior } from '@coach/data';
import type { BattleState } from '@coach/battle-state';
import { Dex } from '@pkmn/dex';

export interface RequestPokemonLike {
  ident: string;
  details: string;
  condition: string;
  active?: boolean;
  moves: string[];
}

export interface SwitchChoice {
  /** Posição 1-based no time do pedido (para `switch N`). */
  slot: number;
  species: string;
  score: number;
  notes: string[];
}

const GEN = 9 as const;

function speciesAndLevel(details: string): { species: string; level: number } {
  const [name, levelPart] = details.split(',').map((p) => p.trim());
  const m = /^L(\d+)/.exec(levelPart ?? '');
  return { species: name ?? details, level: m ? Number(m[1]) : 50 };
}

function hpFraction(condition: string): number | null {
  const m = /^(\d+)\/(\d+)/.exec(condition);
  if (!m) return null; // "0 fnt" ou formato inesperado
  const max = Number(m[2]);
  return max > 0 ? Number(m[1]) / max : null;
}

function activeSpecies(state: BattleState, side: 'p1' | 'p2'): { species: string; level: number } | null {
  const s = state.sides[side];
  const p = s?.team[Object.values(s.active)[0] ?? -1];
  if (!p?.species.value) return null;
  return { species: p.species.value, level: p.level.value ?? 50 };
}

/** Golpes do adversário: observados; se não houver, pool dos papéis do prior. */
function opponentMoves(state: BattleState, side: 'p1' | 'p2', species: string): string[] {
  const s = state.sides[side];
  const p = s?.team[Object.values(s.active)[0] ?? -1];
  const observed = p?.moves.map((m) => m.name) ?? [];
  if (observed.length) return observed;
  const prior = randbatsPrior(species);
  if (!prior) return [];
  return [...new Set(prior.roles.flatMap((r) => r.moves))];
}

/** Dano médio (% do HP) de um atacante contra um defensor, usando o motor de dano. */
function midPercent(attacker: Combatant, defender: Combatant, move: string): number {
  try {
    const d = estimateDamage(GEN, attacker, defender, move);
    const info = getMove(GEN, move);
    const acc = !info ? 0 : info.accuracy === true ? 1 : info.accuracy / 100;
    return ((d.minPercent + d.maxPercent) / 200) * acc * 100;
  } catch {
    return 0;
  }
}

export function chooseSwitch(state: BattleState, ourSide: 'p1' | 'p2', team: RequestPokemonLike[]): SwitchChoice | null {
  const theirSide = ourSide === 'p1' ? 'p2' : 'p1';
  const foe = activeSpecies(state, theirSide);
  if (!foe) return null;
  const foeMoves = opponentMoves(state, theirSide, foe.species);
  const notes: string[] = [];
  if (foeMoves.length === 0) notes.push('adversário sem golpe conhecido: ameaça = 0 (não modelada)');

  let best: SwitchChoice | null = null;
  team.forEach((p, i) => {
    if (p.active) return;
    const hp = hpFraction(p.condition);
    if (hp === null || hp <= 0) return; // desmaiado
    const me = speciesAndLevel(p.details);
    const meCombatant: Combatant = { species: me.species, level: me.level };
    const foeCombatant: Combatant = { species: foe.species, level: foe.level };

    const myMoves = p.moves
      .map((id) => Dex.moves.get(id))
      .filter((m) => m.exists)
      .map((m) => m.name)
      .filter((n) => getMove(GEN, n) && getMove(GEN, n)!.category !== 'Status');
    const attack = Math.max(0, ...myMoves.map((n) => midPercent(meCombatant, foeCombatant, n)));
    const threat = Math.max(0, ...foeMoves.map((n) => midPercent(foeCombatant, meCombatant, n)));
    const score = attack * hp - threat;
    if (!best || score > best.score) {
      best = { slot: i + 1, species: me.species, score, notes: [] };
    }
  });
  if (!best) return null;
  return { ...(best as SwitchChoice), notes };
}
