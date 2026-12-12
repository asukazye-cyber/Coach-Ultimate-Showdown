/**
 * Busca estratégica de UM turno em duelo 1v1, com informação oculta.
 *
 * Modelo:
 *  - Nós de chance (Expectimax) sobre HIPÓTESES do adversário (sets com pesos
 *    declarados pelo chamador). A decisão do jogador é tomada SEM saber a hipótese:
 *      valor(u) = Σ_h w_h · min_t V(h, u, t)
 *  - Minimax: o adversário escolhe t sabendo u (pior caso; turnos são simultâneos
 *    no Showdown, então isto é um limite inferior conservador).
 *  - Nós de chance para acurácia e para ordem indeterminada de velocidade (50/50).
 *
 * Avaliação de folha: fração de HP restante (nós) — +1 se o adversário cai,
 * −1 se o jogador cai, senão HP_nosso − HP_adversário.
 *
 * Limitações: somente golpes de dano (golpes de status não têm efeito modelado),
 * um turno de profundidade, sem trocas. Não há caminho para enviar decisões a
 * servidor algum: é função pura.
 */
import { getMove, type Gen } from '@coach/data';
import { estimateDamageCached, type Combatant } from '@coach/damage-engine';
import { moveFirst, speedRange, type SpeedInput } from '@coach/speed-engine';

export type DamageMode = 'min' | 'mid' | 'max';
export { duelFromState, StateNotReadyError, type FromStateOptions, type FromStateResult } from './from-state';

export interface Hypothesis {
  id: string;
  /** Peso relativo (prior). Normalizado internamente. */
  weight: number;
  combatant: Combatant;
  /** Golpes que o adversário pode ter nesta hipótese. */
  moves: string[];
  speed: SpeedInput;
}

export interface Side {
  combatant: Combatant;
  /** HP como fração do máximo, 0–1. */
  hp: number;
  moves: string[];
  speed: SpeedInput;
}

export interface DuelInput {
  gen: Gen;
  us: Side;
  /** HP do adversário como fração, observado. */
  themHp: number;
  hypotheses: Hypothesis[];
}

interface Option {
  name: string;
  /** Dano como fração do HP máximo do alvo: [min, max]. */
  frac: [number, number];
  accuracy: number;
  priority: number;
}

interface State {
  us: number;
  them: number;
}

export interface Decision {
  mode: DamageMode;
  /** Valor esperado de cada golpe nosso (robusto ao adversário). */
  values: Record<string, number>;
  best: string;
}

/** Troca voluntária candidata: Pokémon que entra (HP e stats do próprio time). */
export interface SwitchCandidate {
  /** Identificador do candidato (ex.: `switch:3`). */
  key: string;
  side: Side;
}

export interface SearchReport {
  decisions: Record<DamageMode, Decision>;
  /**
   * Valor de cada troca voluntária por modo de dano (vazio se não houver candidatos).
   * Trocar gasta o turno: o adversário ataca quem entra e nós não atacamos.
   */
  switches: Record<DamageMode, Record<string, number>>;
  /** Melhor golpe em todos os modos de dano, se houver consenso. */
  robustBest: string | null;
  /** Nós de folha avaliados. */
  nodes: number;
  /** Suposições de modelagem usadas (ordem indeterminada, etc.). */
  assumptions: string[];
}

const pick = (m: DamageMode, [lo, hi]: [number, number]): number =>
  m === 'min' ? lo : m === 'max' ? hi : (lo + hi) / 2;

function damaging(gen: Gen, names: string[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const info = getMove(gen, n);
    if (!info) throw new Error(`Golpe "${n}" não existe na geração ${gen}.`);
    if (info.category !== 'Status') out.push(n);
  }
  return out;
}

function optionsFor(gen: Gen, attacker: Combatant, defender: Combatant, names: string[]): Option[] {
  return names.map((name) => {
    const d = estimateDamageCached(gen, attacker, defender, name);
    const info = getMove(gen, name)!;
    return {
      name,
      frac: [d.minPercent / 100, d.maxPercent / 100],
      accuracy: info.accuracy === true ? 1 : info.accuracy / 100,
      priority: info.priority,
    };
  });
}

/** Ordem de ataque: prioridade primeiro; depois velocidade. Retorna probabilidades. */
function orderOf(
  gen: Gen,
  us: Side,
  them: SpeedInput,
  uOpt: Option,
  tOpt: Option,
  assumptions: Set<string>,
): { us: number; them: number } {
  if (uOpt.priority !== tOpt.priority) {
    return uOpt.priority > tOpt.priority ? { us: 1, them: 0 } : { us: 0, them: 1 };
  }
  const a = speedRange(gen, us.speed);
  const b = speedRange(gen, them);
  const r = moveFirst(a, b);
  if (r === 'a') return { us: 1, them: 0 };
  if (r === 'b') return { us: 0, them: 1 };
  if (r === 'empate') {
    assumptions.add('velocidade empatada: ordem 50/50');
    return { us: 0.5, them: 0.5 };
  }
  assumptions.add('ordem indeterminada pelas faixas de velocidade: 50/50');
  return { us: 0.5, them: 0.5 };
}

function evaluate(s: State): number {
  if (s.them <= 0 && s.us <= 0) return 0;
  if (s.them <= 0) return 1;
  if (s.us <= 0) return -1;
  return s.us - s.them;
}

/**
 * Valor esperado de um turno em que nós usamos `u` e o adversário usa `t`,
 * na hipótese `h`, com dano no modo indicado.
 */
function turnValue(
  start: State,
  order: { us: number; them: number },
  u: Option,
  t: Option,
  mode: DamageMode,
  counter: { nodes: number },
): number {
  let total = 0;
  if (start.us <= 0 || start.them <= 0) {
    counter.nodes++;
    return evaluate(start);
  }
  const branch = (first: 'us' | 'them', prob: number) => {
    const firstMove = first === 'us' ? u : t;
    const secondMove = first === 'us' ? t : u;
    // Primeiro atacante: acerta com p = accuracy.
    for (const hits of [true, false]) {
      const p = hits ? firstMove.accuracy : 1 - firstMove.accuracy;
      if (p === 0) continue;
      let s: State = { ...start };
      if (hits) {
        if (first === 'us') s = { ...s, them: s.them - pick(mode, firstMove.frac) };
        else s = { ...s, us: s.us - pick(mode, firstMove.frac) };
      }
      // O segundo atacante só age se ele próprio ainda estiver vivo.
      const secondAlive = first === 'us' ? s.them > 0 : s.us > 0;
      if (secondAlive) {
        for (const hits2 of [true, false]) {
          const p2 = hits2 ? secondMove.accuracy : 1 - secondMove.accuracy;
          if (p2 === 0) continue;
          let s2 = s;
          if (hits2) {
            if (first === 'us') s2 = { ...s2, us: s2.us - pick(mode, secondMove.frac) };
            else s2 = { ...s2, them: s2.them - pick(mode, secondMove.frac) };
          }
          counter.nodes++;
          total += prob * p * p2 * evaluate(s2);
        }
      } else {
        counter.nodes++;
        total += prob * p * evaluate(s);
      }
    }
  };
  if (order.us > 0) branch('us', order.us);
  if (order.them > 0) branch('them', order.them);
  return total;
}

/** Decide o melhor golpe para um modo de dano. */
/**
 * Modelo da resposta do adversário (variantes para avaliação):
 * - 'worst' (padrão, 3a): min sobre as respostas (conservador);
 * - 'average': média uniforme sobre as respostas (adversário joga ao acaso);
 * - 'none': o adversário não responde (só nosso golpe; ablação).
 */
export type OpponentModel = 'worst' | 'average' | 'none';

function decideMode(
  input: DuelInput,
  mode: DamageMode,
  assumptions: Set<string>,
  counter: { nodes: number },
  opponent: OpponentModel = 'worst',
): Decision {
  const ourNames = damaging(input.gen, input.us.moves);
  if (ourNames.length === 0) throw new Error('Nenhum golpe ofensivo disponível para o jogador.');

  const totalWeight = input.hypotheses.reduce((acc, h) => acc + h.weight, 0);
  if (!(totalWeight > 0)) throw new Error('Pesos das hipóteses devem somar mais que zero.');

  // Por hipótese: opções nossas (dano a eles) e deles (dano a nós).
  const perHyp = input.hypotheses.map((h) => {
    const theirNames = damaging(input.gen, h.moves);
    return {
      w: h.weight / totalWeight,
      ours: optionsFor(input.gen, input.us.combatant, h.combatant, ourNames),
      theirs:
        opponent !== 'none' && theirNames.length > 0
          ? optionsFor(input.gen, h.combatant, input.us.combatant, theirNames)
          : [],
      speed: h.speed,
    };
  });

  const values: Record<string, number> = {};
  for (const name of ourNames) {
    let expected = 0;
    for (const hyp of perHyp) {
      const u = hyp.ours.find((o) => o.name === name)!;
      // Adversário escolhe o pior para nós nesta hipótese.
      // Sem golpes ofensivos conhecidos: não age (valor sem resposta).
      let value = Infinity;
      if (hyp.theirs.length === 0) {
        if (opponent !== 'none') assumptions.add('adversário sem golpes ofensivos nesta hipótese: sem resposta');
        value = turnValueNoCounter(input, u, hyp, mode, assumptions, counter);
      } else if (opponent === 'average') {
        let sum = 0;
        for (const t of hyp.theirs) {
          const order = orderOf(input.gen, input.us, hyp.speed, u, t, assumptions);
          sum += turnValue({ us: input.us.hp, them: input.themHp }, order, u, t, mode, counter);
        }
        value = sum / hyp.theirs.length;
      } else {
        for (const t of hyp.theirs) {
          const order = orderOf(input.gen, input.us, hyp.speed, u, t, assumptions);
          const v = turnValue({ us: input.us.hp, them: input.themHp }, order, u, t, mode, counter);
          value = Math.min(value, v);
        }
      }
      expected += hyp.w * value;
    }
    values[name] = expected;
  }
  const best = ourNames.reduce((a, b) => (values[b]! > values[a]! ? b : a));
  return { mode, values, best };
}

/** Caso sem resposta do adversário: só nosso golpe age. */
function turnValueNoCounter(
  input: DuelInput,
  u: Option,
  hyp: { ours: Option[]; theirs: Option[]; speed: SpeedInput },
  mode: DamageMode,
  _assumptions: Set<string>,
  counter: { nodes: number },
): number {
  let total = 0;
  for (const hits of [true, false]) {
    const p = hits ? u.accuracy : 1 - u.accuracy;
    if (p === 0) continue;
    const them = hits ? input.themHp - pick(mode, u.frac) : input.themHp;
    counter.nodes++;
    total += p * evaluate({ us: input.us.hp, them });
  }
  return total;
}

/**
 * Valor de trocar para `candidate` em um turno. Não causamos dano; o adversário
 * age contra quem entra, com as mesmas hipóteses, acurácia e modelo de resposta
 * ('worst' | 'average' | 'none') dos golpes.
 */
function switchValue(
  input: DuelInput,
  candidate: SwitchCandidate,
  mode: DamageMode,
  opponent: OpponentModel,
  assumptions: Set<string>,
  counter: { nodes: number },
): number {
  const totalWeight = input.hypotheses.reduce((acc, h) => acc + h.weight, 0);
  let expected = 0;
  for (const h of input.hypotheses) {
    const w = h.weight / totalWeight;
    const theirNames = opponent === 'none' ? [] : damaging(input.gen, h.moves);
    const hpIn = candidate.side.hp;
    if (theirNames.length === 0) {
      counter.nodes++;
      expected += w * evaluate({ us: hpIn, them: input.themHp });
      continue;
    }
    const theirs = optionsFor(input.gen, h.combatant, candidate.side.combatant, theirNames);
    const values: number[] = [];
    for (const t of theirs) {
      // Golpe do adversário contra quem entra: acerta com p = accuracy.
      let v = 0;
      for (const hits of [true, false]) {
        const p = hits ? t.accuracy : 1 - t.accuracy;
        if (p === 0) continue;
        const us = hits ? hpIn - pick(mode, t.frac) : hpIn;
        counter.nodes++;
        v += p * evaluate({ us, them: input.themHp });
      }
      values.push(v);
    }
    if (opponent === 'average') {
      expected += w * (values.reduce((a, b) => a + b, 0) / values.length);
    } else {
      expected += w * Math.min(...values);
    }
  }
  if (opponent === 'none') assumptions.add('troca voluntária sem resposta modelada (variante none)');
  return expected;
}

/** Valores das trocas voluntárias por modo de dano. */
export function switchValues(
  input: DuelInput,
  candidates: SwitchCandidate[],
  opponent: OpponentModel = 'worst',
): { byMode: Record<DamageMode, Record<string, number>>; assumptions: string[] } {
  const assumptions = new Set<string>();
  const counter = { nodes: 0 };
  const byMode = { min: {}, mid: {}, max: {} } as Record<DamageMode, Record<string, number>>;
  for (const m of ['min', 'mid', 'max'] as const) {
    for (const c of candidates) byMode[m][c.key] = switchValue(input, c, m, opponent, assumptions, counter);
  }
  return { byMode, assumptions: [...assumptions] };
}

/** Busca completa: decide nos três modos de dano e reporta robustez. */
export function searchTurn(
  input: DuelInput,
  options: { opponent?: OpponentModel; switches?: SwitchCandidate[] } = {},
): SearchReport {
  validate(input);
  const opponent = options.opponent ?? 'worst';
  const assumptions = new Set<string>();
  const counter = { nodes: 0 };
  const modes: DamageMode[] = ['min', 'mid', 'max'];
  const decisions = {} as Record<DamageMode, Decision>;
  for (const m of modes) decisions[m] = decideMode(input, m, assumptions, counter, opponent);
  const bests = new Set(modes.map((m) => decisions[m].best));
  const sw = switchValues(input, options.switches ?? [], opponent);
  for (const a of sw.assumptions) assumptions.add(a);
  return {
    decisions,
    switches: sw.byMode,
    robustBest: bests.size === 1 ? decisions.mid.best : null,
    nodes: counter.nodes,
    assumptions: [...assumptions],
  };
}

function validate(input: DuelInput): void {
  if (input.us.hp < 0 || input.us.hp > 1) throw new RangeError('HP do jogador deve estar entre 0 e 1.');
  if (input.themHp < 0 || input.themHp > 1) throw new RangeError('HP do adversário deve estar entre 0 e 1.');
  if (input.hypotheses.length === 0) throw new Error('É necessária ao menos uma hipótese do adversário.');
  for (const h of input.hypotheses) {
    if (!(h.weight >= 0)) throw new RangeError(`Peso inválido na hipótese ${h.id}.`);
  }
}
