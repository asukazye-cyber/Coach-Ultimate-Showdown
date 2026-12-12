/**
 * Prior de conjuntos da Random Battle gen 9 (snapshot do pokemon-showdown 0.11.11).
 * Dados em `randbats/gen9-sets.json`. Ver `randbats/README.md`.
 *
 * Isto é um PRIOR (possibilidades com peso declarado), não um fato sobre o adversário.
 */
import { Dex } from '@pkmn/dex';
import rawSets from '../randbats/gen9-sets.json';

export interface RandbatsRole {
  role: string;
  /** Golpes possíveis deste papel (pool inteiro). */
  moves: string[];
  abilities: string[];
}

export interface RandbatsSpecies {
  /** Nível típico do conjunto (o nível real vem do protocolo, quando observado). */
  level: number;
  roles: RandbatsRole[];
}

interface RawSets {
  [speciesId: string]: { level: number; sets: Array<{ role: string; movepool: string[]; abilities: string[] }> };
}

// Import estático de JSON: funciona no Node (testes) e no navegador (Vite).
const data = rawSets as RawSets;

/**
 * Prior de papéis para uma espécie, ou `undefined` se não houver dados.
 * Formas cosméticas usam a espécie base (mesmas estatísticas e mesmos conjuntos).
 */
export function randbatsPrior(speciesName: string): RandbatsSpecies | undefined {
  const info = Dex.species.get(speciesName);
  if (!info.exists) return undefined;
  const hit = data[info.id] ?? (info.baseSpecies ? data[Dex.species.get(info.baseSpecies).id] : undefined);
  if (!hit) return undefined;
  return {
    level: hit.level,
    roles: hit.sets.map((s) => ({ role: s.role, moves: [...s.movepool], abilities: [...s.abilities] })),
  };
}
