/**
 * Motor de velocidade. Fórmula de atributo da 3ª geração em diante (ver
 * testes, que comparam com @smogon/calc). Gerações 1 e 2 não são suportadas.
 *
 * Com EV ou natureza desconhecidos, devolve FAIXAS: nunca um valor pontual
 * apresentado como revelado.
 */
import { getSpecies, type Gen } from '@coach/data';

export type Outcome = 'a' | 'b' | 'empate' | 'indeterminado';

export interface SpeedInput {
  species: string;
  level?: number;
  /** Multiplicador de natureza para Speed: 1.1, 1 ou 0.9. Se omitido, faixa 0.9–1.1. */
  natureMultiplier?: 0.9 | 1 | 1.1;
  /** EV de Speed conhecido. Se omitido, faixa 0–252. */
  speedEvs?: number;
  /**
   * Estatística de Speed JÁ CONHECIDA (ex.: a que o servidor informa no pedido do
   * próprio jogador, sem estágio). Substitui natureza/EV/IV. Estágio e modificadores
   * ainda se aplicam.
   */
  exactSpeed?: number;
  ivSpeed?: number;
  /** Estágio de Speed (-6 a +6). */
  boost?: number;
  /** Multiplicador de itens/status conhecido (ex.: Choice Scarf 1.5, paralisia 0.5). */
  modifier?: number;
  /**
   * Multiplicadores POSSÍVEIS quando o item/status não é conhecido (ex.: [1, 1.5]
   * para "pode ser Choice Scarf"). A faixa cobre todos eles. Ignorado se `modifier` for dado.
   */
  possibleModifiers?: number[];
}

export interface SpeedRange {
  min: number;
  max: number;
  /** Suposições usadas. */
  assumptions: string[];
}

/** Estatística de atributo (exceto HP), gen 3+ com IV e EV. */
export function statFormula(base: number, level: number, iv: number, ev: number, nature: number): number {
  const inner = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
  return Math.floor((inner + 5) * nature);
}

/** Multiplicador de estágio: stage -6..+6 → [2/8 .. 8/2]. */
export function stageMultiplier(stage: number): number {
  if (stage < -6 || stage > 6 || !Number.isInteger(stage)) {
    throw new RangeError(`Estágio inválido: ${stage}. Use inteiro de -6 a 6.`);
  }
  return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
}

function baseSpeed(gen: number, species: string): number {
  if (gen < 3 || gen > 9 || !Number.isInteger(gen)) {
    throw new RangeError(`Geração ${gen} não suportada pelo motor de velocidade (use 3 a 9).`);
  }
  const s = getSpecies(gen, species);
  if (!s) throw new Error(`Espécie "${species}" não existe na geração ${gen}.`);
  return s.baseStats.spe;
}

/** Faixa de velocidade efetiva de um Pokémon. */
export function speedRange(gen: Gen, input: SpeedInput): SpeedRange {
  const level = input.level ?? 50;
  const base = baseSpeed(gen, input.species);
  const iv = input.ivSpeed ?? 31;
  const assumptions: string[] = [];

  const evs = input.speedEvs ?? null;
  const evMin = evs ?? 0;
  const evMax = evs ?? 252;
  if (evs === null) assumptions.push('EV de Speed desconhecido: faixa 0–252');

  const nMin = input.natureMultiplier ?? 0.9;
  const nMax = input.natureMultiplier ?? 1.1;
  if (input.natureMultiplier === undefined) assumptions.push('natureza desconhecida: faixa ×0,9–×1,1');

  const modifiers =
    input.modifier !== undefined
      ? [input.modifier]
      : (input.possibleModifiers ?? [1]);
  if (input.modifier === undefined && input.possibleModifiers !== undefined) {
    assumptions.push(`item/status desconhecido: modificadores possíveis ${modifiers.join(', ')}`);
  }
  const stage = stageMultiplier(input.boost ?? 0);
  const apply = (n: number, m: number) => Math.floor(Math.floor(n * stage) * m);

  let min = Infinity;
  let max = -Infinity;
  if (input.exactSpeed !== undefined) {
    if (!Number.isInteger(input.exactSpeed) || input.exactSpeed <= 0) {
      throw new RangeError(`Speed exata inválida: ${input.exactSpeed}.`);
    }
    assumptions.push('Speed exata informada (revelada ao jogador): sem faixa de EV/natureza');
    for (const m of modifiers) {
      const v = apply(input.exactSpeed, m);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    return { min, max, assumptions };
  }
  for (const m of modifiers) {
    min = Math.min(min, apply(statFormula(base, level, iv, evMin, nMin), m));
    max = Math.max(max, apply(statFormula(base, level, iv, evMax, nMax), m));
  }
  return { min, max, assumptions };
}

/** Compara duas faixas. Responde apenas o que é certo pelas faixas. */
export function moveFirst(a: SpeedRange, b: SpeedRange): Outcome {
  if (a.min > b.max) return 'a';
  if (b.min > a.max) return 'b';
  if (a.min === a.max && b.min === b.max && a.min === b.min) return 'empate';
  return 'indeterminado';
}
