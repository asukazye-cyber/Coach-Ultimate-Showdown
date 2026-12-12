/**
 * Motor de dano. Usa @smogon/calc (MIT) como implementação de referência e
 * devolve faixas, nunca valores pontuais apresentados como certos.
 *
 * Cada suposição feita (EV, natureza, item não revelados) é listada em
 * `assumptions`, para que a interface possa mostrar o que é hipótese.
 */
import { Field as CalcField, Generations, Move, Pokemon, Side, calculate, type StatsTable } from '@smogon/calc';
import { calcSpeciesName, getMove, getSpecies, type Gen } from '@coach/data';

export const ENGINE_SOURCE = '@smogon/calc@0.12.0';

export interface Combatant {
  species: string;
  level?: number;
  nature?: string;
  /** EVs conhecidos. Se omitido, usa 0 e registra suposição. */
  evs?: Partial<StatsTable>;
  ivs?: Partial<StatsTable>;
  item?: string;
  ability?: string;
  status?: string;
  boosts?: Partial<StatsTable>;
  /** Provém de observação direta (true) ou de hipótese (false). */
  revealedItem?: boolean;
}

export interface Field {
  weather?: 'Sun' | 'Rain' | 'Sand' | 'Snow';
  terrain?: 'Electric' | 'Grassy' | 'Misty' | 'Psychic';
  isCrit?: boolean;
  reflect?: boolean;
  lightScreen?: boolean;
  /** Número de alvos (singles = 1). */
  spread?: boolean;
}

export interface DamageResult {
  /** Dano mínimo e máximo em HP absoluto. */
  min: number;
  max: number;
  /** Porcentagem do HP máximo do defensor. */
  minPercent: number;
  maxPercent: number;
  /** Texto descritivo gerado pela biblioteca de referência. */
  description: string;
  /** Suposições usadas. Vazio apenas se tudo foi informado. */
  assumptions: string[];
  source: typeof ENGINE_SOURCE;
}

function assertKnown(gen: Gen, species: string, move?: string): void {
  if (!getSpecies(gen, species)) {
    throw new Error(`Espécie "${species}" não existe na geração ${gen}.`);
  }
  if (move !== undefined && !getMove(gen, move)) {
    throw new Error(`Golpe "${move}" não existe na geração ${gen}.`);
  }
}

function buildPokemon(gen: Gen, c: Combatant): Pokemon {
  return new Pokemon(Generations.get(gen), calcSpeciesName(gen, c.species), {
    level: c.level ?? 50,
    nature: (c.nature ?? 'Serious') as never,
    evs: c.evs ?? {},
    ivs: c.ivs ?? {},
    ...(c.item !== undefined ? { item: c.item } : {}),
    ...(c.ability !== undefined ? { ability: c.ability } : {}),
    ...(c.status !== undefined ? { status: c.status as never } : {}),
    boosts: c.boosts ?? {},
  });
}

/**
 * Variantes plausíveis de um combatente para o stat relevante.
 * - EV desconhecido: extremos 0 e 252 (o dano é monótono no EV, então os extremos
 *   cobrem o intervalo).
 * - Natureza desconhecida: neutra, a que favorece o stat e a que o prejudica.
 * Se o campo for conhecido, há uma única variante, que é exatamente o informado.
 */
interface Variant {
  evs: Partial<StatsTable>;
  nature: string;
  label: string;
}

const UP_NATURE: Record<string, string> = { atk: 'Adamant', spa: 'Modest', def: 'Bold', spd: 'Calm' };
const DOWN_NATURE: Record<string, string> = { atk: 'Modest', spa: 'Adamant', def: 'Lonely', spd: 'Naughty' };

function variantsFor(c: Combatant, stats: (keyof StatsTable)[], natureStat: keyof StatsTable): Variant[] {
  const evOptions: Partial<StatsTable>[] = [];
  if (c.evs !== undefined) {
    evOptions.push(c.evs);
  } else {
    // Combinações dos extremos para cada stat relevante.
    const combos: Partial<StatsTable>[] = [{}];
    for (const st of stats) {
      const next: Partial<StatsTable>[] = [];
      for (const base of combos) for (const v of [0, 252]) next.push({ ...base, [st]: v });
      combos.splice(0, combos.length, ...next);
    }
    evOptions.push(...combos);
  }
  const natureOptions =
    c.nature !== undefined
      ? [{ nature: c.nature, label: `natureza ${c.nature}` }]
      : [
          { nature: 'Serious', label: 'natureza neutra' },
          { nature: UP_NATURE[natureStat] ?? 'Serious', label: 'natureza +' },
          { nature: DOWN_NATURE[natureStat] ?? 'Serious', label: 'natureza −' },
        ];
  const out: Variant[] = [];
  for (const evs of evOptions) {
    for (const n of natureOptions) out.push({ evs, nature: n.nature, label: n.label });
  }
  return out;
}

/**
 * Calcula a faixa de dano de um golpe.
 *
 * Quando EV ou natureza de algum combatente são desconhecidos, o resultado é a
 * faixa [menor, maior] entre todas as variantes plausíveis (ver variantsFor).
 *
 * Item hipotético (`revealedItem: false`) amplia a faixa: entram os cenários
 * COM e SEM o item. Item ausente (`undefined`) é assumido como nenhum e isso é
 * registrado; esse caso não enumera todos os itens possíveis (limitação).
 */
export function estimateDamage(
  gen: Gen,
  attacker: Combatant,
  defender: Combatant,
  moveName: string,
  field: Field = {},
): DamageResult {
  assertKnown(gen, attacker.species);
  assertKnown(gen, defender.species, moveName);
  const g = Generations.get(gen);
  const move = new Move(g, moveName, { isCrit: field.isCrit ?? false });
  const offensive = move.category === 'Special' ? 'spa' : 'atk';
  const defensive = move.category === 'Special' ? 'spd' : 'def';

  const assumptions: string[] = [];
  if (attacker.item === undefined) assumptions.push('atacante: sem item assumido');
  else if (attacker.revealedItem === false) assumptions.push(`atacante: item "${attacker.item}" é hipótese; faixa inclui com e sem ele`);
  if (defender.item === undefined) assumptions.push('defensor: sem item assumido');
  else if (defender.revealedItem === false) assumptions.push(`defensor: item "${defender.item}" é hipótese; faixa inclui com e sem ele`);
  if (attacker.evs === undefined) assumptions.push(`atacante: EV de ${offensive} desconhecido → faixa 0–252`);
  if (defender.evs === undefined) assumptions.push('defensor: EV de HP/defesa desconhecidos → faixa 0–252');
  if (attacker.nature === undefined) assumptions.push('atacante: natureza desconhecida → faixa neutra/±');
  if (defender.nature === undefined) assumptions.push('defensor: natureza desconhecida → faixa neutra/±');

  // Item hipotético: cenários com o item e sem ele. Item revelado ou ausente: um cenário.
  const itemVariants = (c: Combatant): (string | undefined)[] =>
    c.item !== undefined && c.revealedItem === false ? [c.item, undefined] : [c.item];

  const atkVariants = variantsFor(attacker, [offensive], offensive);
  const defVariants = variantsFor(defender, ['hp', defensive], defensive);
  const atkItems = itemVariants(attacker);
  const defItems = itemVariants(defender);

  const calcField = new CalcField({
    gameType: field.spread ? 'Doubles' : 'Singles',
    ...(field.weather !== undefined ? { weather: field.weather } : {}),
    ...(field.terrain !== undefined ? { terrain: field.terrain } : {}),
    defenderSide: new Side({
      isReflect: field.reflect ?? false,
      isLightScreen: field.lightScreen ?? false,
    }),
  });

  let min = Infinity;
  let max = -Infinity;
  let minPct = Infinity;
  let maxPct = -Infinity;
  let maxDescription = '';
  let scenarios = 0;
  for (const av of atkVariants) {
    for (const dv of defVariants) {
      for (const ai of atkItems) {
        for (const di of defItems) {
          const atk = buildPokemon(gen, { ...attacker, evs: av.evs, nature: av.nature, item: ai });
          const def = buildPokemon(gen, { ...defender, evs: dv.evs, nature: dv.nature, item: di });
          const r = calculate(g, atk, def, move, calcField);
          const [lo, hi] = r.range();
          const hp = def.maxHP();
          scenarios++;
          min = Math.min(min, lo);
          minPct = Math.min(minPct, (lo / hp) * 100);
          if (hi > max) {
            max = hi;
            maxDescription = safeDesc(r);
          }
          maxPct = Math.max(maxPct, (hi / hp) * 100);
        }
      }
    }
  }

  const description =
    max === 0
      ? 'Sem dano (imunidade ou golpe sem dano)'
      : scenarios > 1
        ? `${min}–${max} sobre ${scenarios} cenários plausíveis (maior: ${maxDescription})`
        : maxDescription;

  return {
    min,
    max,
    minPercent: round1(minPct),
    maxPercent: round1(maxPct),
    description,
    assumptions,
    source: ENGINE_SOURCE,
  };
}

/** desc() da biblioteca lança erro para dano zero; tratamos fora deste caminho. */
function safeDesc(r: { desc: (err?: boolean) => string; range: () => [number, number] }): string {
  const [, hi] = r.range();
  return hi === 0 ? 'Sem dano' : r.desc(false);
}

const round1 = (n: number) => Math.round(n * 10) / 10;
export * from './cache';
