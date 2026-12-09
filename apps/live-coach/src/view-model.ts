/**
 * Transforma BattleState em um modelo de visualização SOMENTE LEITURA.
 * Nenhuma função aqui decide jogadas. Cada valor carrega sua proveniência.
 */
import type { Field, PokemonState, Provenance, BattleState } from '@coach/battle-state';
import { buildBattleState } from '@coach/battle-state';
import { parseLog } from '@coach/battle-parser';

export interface FieldView {
  label: string;
  value: string;
  provenance: Provenance;
}

export interface PokemonView {
  nickname: string;
  active: boolean;
  fainted: boolean;
  fields: FieldView[];
  moves: string[];
}

export interface SideView {
  side: string;
  name: string;
  pokemon: PokemonView[];
}

export interface BattleView {
  header: FieldView[];
  sides: SideView[];
  ended: boolean;
  /** Quantas linhas do log não foram reconhecidas. Nunca ocultadas. */
  unknownLines: number;
  counts: Record<Provenance, number>;
}

const PROV_LABEL: Record<Provenance, string> = {
  revealed: 'revelado',
  inferred: 'inferido',
  unknown: 'desconhecido',
};
export const provenanceLabel = (p: Provenance): string => PROV_LABEL[p];

function field<T>(label: string, f: Field<T>, format: (v: T) => string = String): FieldView {
  return {
    label,
    value: f.value === null ? '—' : format(f.value),
    provenance: f.provenance,
  };
}

function pokemonView(p: PokemonState): PokemonView {
  const hp = p.hp.value;
  return {
    nickname: p.nickname,
    active: p.active,
    fainted: p.fainted,
    fields: [
      field('Espécie', p.species),
      field('Nível', p.level),
      field('HP', p.hp, () => `${hp!.current}/${hp!.max}`),
      field('Status', p.status, (s) => (s === '' ? 'nenhum' : s)),
      field('Item', p.item),
      field('Habilidade', p.ability),
    ],
    moves: p.moves.map((m) => m.name),
  };
}

export function toBattleView(state: BattleState): BattleView {
  const counts: Record<Provenance, number> = { revealed: 0, inferred: 0, unknown: 0 };
  const sides: SideView[] = Object.values(state.sides)
    .filter((s): s is NonNullable<typeof s> => s !== undefined)
    .map((s) => ({
      side: s.side,
      name: s.name.value ?? s.side,
      pokemon: s.team.map(pokemonView),
    }));

  const header: FieldView[] = [
    field('Geração', state.gen),
    field('Formato', state.tier),
    { label: 'Turno', value: String(state.turn), provenance: state.turn > 0 ? 'revealed' : 'unknown' },
    field('Clima', state.weather),
    field('Vencedor', state.winner),
  ];

  for (const f of [...header, ...sides.flatMap((s) => s.pokemon.flatMap((p) => p.fields))]) {
    counts[f.provenance]++;
  }

  return {
    header,
    sides,
    ended: state.ended,
    unknownLines: state.unknownLines.length,
    counts,
  };
}

/** Atalho usado pela interface: texto do log → visualização. */
export function viewFromLog(log: string): BattleView {
  return toBattleView(buildBattleState(parseLog(log)));
}
