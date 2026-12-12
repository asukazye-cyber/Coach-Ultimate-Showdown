/**
 * Acesso a dados de espécies e golpes por geração, via @pkmn/dex (MIT).
 * A geração é sempre explícita: nunca assumimos a geração mais recente.
 */
import { Dex, type Species } from '@pkmn/dex';

export type Gen = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface SpeciesInfo {
  name: string;
  /** Geração em que a espécie foi introduzida (não a geração consultada). */
  introducedGen: number;
  /** Valor retornado pelo @pkmn/dex para entradas fora do padrão (ex.: 'Future'), ou null. */
  nonstandard: string | null;
  gen: Gen;
  types: string[];
  baseStats: Record<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe', number>;
  abilities: string[];
}

export interface MoveInfo {
  name: string;
  introducedGen: number;
  nonstandard: string | null;
  gen: Gen;
  type: string;
  category: 'Physical' | 'Special' | 'Status';
  basePower: number;
  /** `true` para golpes que nunca erram; senão, porcentagem. */
  accuracy: true | number;
  priority: number;
}

export function isGen(value: number): value is Gen {
  return Number.isInteger(value) && value >= 1 && value <= 9;
}

function assertGen(gen: number): asserts gen is Gen {
  if (!isGen(gen)) throw new RangeError(`Geração inválida: ${gen}. Use 1 a 9.`);
}

/**
 * Retorna a espécie, ou undefined se ela não existir na geração pedida.
 * ATENÇÃO: `exists` do @pkmn/dex indica apenas presença no catálogo; a validação
 * de geração usa `introducedGen <= gen`.
 */
export function getSpecies(gen: number, name: string): SpeciesInfo | undefined {
  assertGen(gen);
  const s = Dex.forGen(gen).species.get(name);
  if (!s.exists || s.gen > gen) return undefined;
  return {
    name: s.name,
    introducedGen: s.gen,
    nonstandard: s.isNonstandard ?? null,
    gen,
    types: [...s.types],
    baseStats: { ...s.baseStats },
    abilities: Object.values(s.abilities).filter((a): a is string => typeof a === 'string'),
  };
}

/** Retorna o golpe, ou undefined se ele não existir na geração pedida. */
export function getMove(gen: number, name: string): MoveInfo | undefined {
  assertGen(gen);
  const m = Dex.forGen(gen).moves.get(name);
  if (!m.exists || m.gen > gen) return undefined;
  return {
    name: m.name,
    introducedGen: m.gen,
    nonstandard: m.isNonstandard ?? null,
    gen,
    type: m.type,
    category: m.category,
    basePower: m.basePower,
    accuracy: m.accuracy,
    priority: m.priority,
  };
}

/**
 * Nome da espécie aceito pelo motor de dano (@smogon/calc).
 *
 * Formas COSMÉTICAS (ex.: `Sawsbuck-Summer`) têm as mesmas estatísticas da espécie
 * base e o calc não as reconhece pelo nome. Para elas, usa a espécie base. Formas
 * reais (ex.: `Deoxys-Attack`, com stats próprios) mantêm o nome original; nunca
 * trocamos uma forma real pela base.
 */
function sameForm(a: Species, b: Species): boolean {
  const stats = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;
  if (!stats.every((k) => a.baseStats[k] === b.baseStats[k])) return false;
  if (a.types.length !== b.types.length || a.types.some((t, i) => t !== b.types[i])) return false;
  const ab = (s: Species) => Object.values(s.abilities).sort().join('|');
  return ab(a) === ab(b);
}

export function calcSpeciesName(gen: number, name: string): string {
  assertGen(gen);
  const info = Dex.species.get(name);
  if (!info.exists) return name;
  // Alias de forma que o Dex resolve para a própria base (ex.: Deoxys-Normal → Deoxys).
  if (info.name !== name && info.name === info.baseSpecies) return info.name;
  if (!info.baseSpecies || info.baseSpecies === info.name) return name;
  const base = Dex.species.get(info.baseSpecies);
  if (base.exists && (base.cosmeticFormes ?? []).includes(info.name)) return base.name;
  // Forma sem entrada própria no calc (ex.: Deoxys-Normal) é equivalente à base
  // só se stats, tipos e habilidades coincidirem. Stats iguais não bastam (Arceus-*).
  if (base.exists && sameForm(info, base)) return base.name;
  return name;
}

export { randbatsPrior, type RandbatsRole, type RandbatsSpecies } from './randbats';
