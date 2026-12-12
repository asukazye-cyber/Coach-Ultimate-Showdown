/**
 * Ponte pura entre o estado observado (`BattleState`) e a busca de um turno.
 *
 * Não envia nada a servidor algum. Só lê o estado e monta um `DuelInput`.
 *
 * Limitações declaradas (ver `assumptions` no retorno):
 *  - Nossos golpes NÃO vêm do estado (o servidor só mostra golpes revelados
 *    para o adversário). O chamador deve informar nossos golpes a partir do
 *    pedido de decisão.
 *  - O adversário é modelado apenas com os golpes JÁ OBSERVADOS, com peso 1.
 *    Golpes não revelados são ignorados: a busca é otimista sobre a resposta
 *    do adversário até a Fase 4 (conjuntos prováveis).
 *  - Itens, habilidades e EVs não observados entram como faixa/suposição do
 *    motor de dano, nunca como valor revelado.
 */
import type { BattleState, PokemonState, SideState } from '@coach/battle-state';
import type { Combatant } from '@coach/damage-engine';
import type { SpeedInput } from '@coach/speed-engine';
import type { Gen } from '@coach/data';
import type { DuelInput, Hypothesis, Side as DuelSide } from './index';

export interface FromStateOptions {
  /** Lado do jogador (ex.: 'p1'). */
  us: 'p1' | 'p2' | 'p3' | 'p4';
  /** Nossos golpes do pedido de decisão (não vêm do estado). */
  ourMoves: string[];
  /** Nosso HP como fração 0–1 (do pedido de decisão, se disponível). */
  ourHpFraction?: number;
  /** EV de Speed nosso, se conhecido. */
  ourSpeedEvs?: number;
  /** Speed exata nossa (ex.: `stats.spe` do pedido, revelada ao jogador). */
  ourExactSpeed?: number;
  /** Nosso item (revelado a nós pelo pedido, não pelo estado). */
  ourItem?: string;
  /**
   * Prior de papéis do adversário (ex.: Random Battle). Cada papel vira uma hipótese
   * com peso uniforme DECLARADO. Os golpes observados sempre entram na hipótese.
   */
  opponentRoles?: Array<{ id: string; moves: string[] }>;
}

export interface FromStateResult {
  input: DuelInput;
  /** Suposições e limitações aplicadas. */
  assumptions: string[];
}

export class StateNotReadyError extends Error {}

function activeOf(side: SideState | undefined): PokemonState | undefined {
  if (!side) return undefined;
  // Posições do protocolo são nomeadas ('a', 'b', ...): usa o primeiro ativo.
  const idx = Object.values(side.active)[0];
  return idx === undefined ? undefined : side.team[idx];
}

function toCombatant(p: PokemonState, ownItem?: string): Combatant {
  const species = p.species.value;
  if (!species) throw new StateNotReadyError('Espécie do Pokémon ativo ainda não observada.');
  const c: Combatant = { species };
  if (p.level.value !== null) c.level = p.level.value;
  if (ownItem) {
    c.item = ownItem;
    c.revealedItem = true;
  } else if (p.item.provenance === 'revealed' && p.item.value) {
    c.item = p.item.value;
    c.revealedItem = true;
  }
  if (p.ability.provenance === 'revealed' && p.ability.value) c.ability = p.ability.value;
  if (p.status.value) c.status = p.status.value;
  if (Object.keys(p.boosts).length) c.boosts = p.boosts as Combatant['boosts'];
  return c;
}

function hpFraction(p: PokemonState): number {
  const hp = p.hp.value;
  if (!hp || hp.max <= 0) throw new StateNotReadyError('HP do Pokémon ativo ainda não observado.');
  return Math.max(0, Math.min(1, hp.current / hp.max));
}

/** Monta o `DuelInput` a partir do estado observado e dos nossos golpes. */
export function duelFromState(state: BattleState, opts: FromStateOptions): FromStateResult {
  if (!state.gen.value) throw new StateNotReadyError('Geração ainda não observada.');
  const gen = state.gen.value as Gen;
  const ours = activeOf(state.sides[opts.us]);
  const theirSide = (Object.keys(state.sides) as Array<keyof typeof state.sides>).find((s) => s !== opts.us);
  const theirs = theirSide ? activeOf(state.sides[theirSide]) : undefined;
  if (!ours) throw new StateNotReadyError('Nosso Pokémon ativo ainda não está no estado.');
  if (!theirs) throw new StateNotReadyError('Pokémon ativo do adversário ainda não está no estado.');
  if (opts.ourMoves.length === 0) throw new Error('Informe ao menos um golpe nosso.');

  const assumptions: string[] = [
    'golpes do adversário limitados aos observados (sem conjuntos prováveis; Fase 4)',
    'nossos golpes vêm do pedido de decisão, não do estado',
  ];

  const ourCombatant = toCombatant(ours, opts.ourItem);
  const theirCombatant = toCombatant(theirs);
  const ourSpeed: SpeedInput = {
    species: ourCombatant.species,
    ...(ourCombatant.level !== undefined ? { level: ourCombatant.level } : {}),
    ...(opts.ourSpeedEvs !== undefined ? { speedEvs: opts.ourSpeedEvs } : {}),
    ...(opts.ourExactSpeed !== undefined ? { exactSpeed: opts.ourExactSpeed } : {}),
  };
  if (opts.ourExactSpeed !== undefined) {
    assumptions.push('Speed exata nossa usada (revelada pelo pedido do próprio jogador)');
  }
  if (opts.ourExactSpeed === undefined && opts.ourSpeedEvs === undefined) {
    assumptions.push('EV de Speed nosso desconhecido: faixa 0–252');
  }
  const theirSpeed: SpeedInput = {
    species: theirCombatant.species,
    ...(theirCombatant.level !== undefined ? { level: theirCombatant.level } : {}),
  };
  assumptions.push('Speed do adversário em faixa (EV e natureza não observados)');

  const observed = theirs.moves.map((m) => m.name);
  const hypotheses: Hypothesis[] = [];
  if (opts.opponentRoles && opts.opponentRoles.length > 0) {
    const n = opts.opponentRoles.length;
    for (const role of opts.opponentRoles) {
      hypotheses.push({
        id: role.id,
        weight: 1 / n,
        combatant: theirCombatant,
        moves: [...new Set([...observed, ...role.moves])],
        speed: theirSpeed,
      });
    }
    assumptions.push(`adversário: ${n} papéis do prior de conjuntos, peso uniforme declarado (não observado)`);
  } else {
    hypotheses.push({
      id: 'observado',
      weight: 1,
      combatant: theirCombatant,
      moves: observed,
      speed: theirSpeed,
    });
    if (observed.length === 0) assumptions.push('adversário sem golpes observados: sem resposta modelada');
  }

  const us: DuelSide = {
    combatant: ourCombatant,
    hp: opts.ourHpFraction ?? hpFraction(ours),
    moves: opts.ourMoves,
    speed: ourSpeed,
  };

  return {
    input: {
      gen,
      us,
      themHp: hpFraction(theirs),
      hypotheses,
    },
    assumptions,
  };
}
