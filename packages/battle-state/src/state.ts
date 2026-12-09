/**
 * Estado de batalha com proveniência explícita.
 *
 * Regra central: todo campo carrega `provenance`:
 *  - 'revealed'  : observado diretamente no protocolo da batalha;
 *  - 'inferred'  : derivado por um modelo (reservado para fases posteriores);
 *  - 'unknown'   : ainda não observado. `value` é null.
 * Hipótese nunca é gravada como 'revealed'.
 *
 * Esta versão é mutável (aplicada via `applyEvent`) por desempenho.
 * Para busca de árvore, use `cloneBattleState`.
 */
import type { BattleEvent, PokemonRef, Side, Details, HpStatus } from '@coach/battle-parser';

export type Provenance = 'revealed' | 'inferred' | 'unknown';

export interface Field<T> {
  value: T | null;
  provenance: Provenance;
}

export const unknownField = <T>(): Field<T> => ({ value: null, provenance: 'unknown' });
export const revealed = <T>(value: T): Field<T> => ({ value, provenance: 'revealed' });

export interface MoveKnowledge {
  name: string;
  /** Golpes usados e observados. Nunca inclui golpes apenas hipotéticos. */
  provenance: 'revealed';
}

export interface PokemonState {
  side: Side;
  /** Apelido exibido no protocolo (identidade em batalha). */
  nickname: string;
  species: Field<string>;
  level: Field<number>;
  gender: Field<string>;
  hp: Field<{ current: number; max: number }>;
  status: Field<string>;
  item: Field<string>;
  ability: Field<string>;
  moves: MoveKnowledge[];
  boosts: Record<string, number>;
  active: boolean;
  fainted: boolean;
  /** Aparece no preview de time (informação parcial do adversário). */
  inTeamPreview: boolean;
}

export interface SideState {
  side: Side;
  name: Field<string>;
  /** Tamanho do time quando informado; desconhecido antes do preview. */
  teamSize: Field<number>;
  team: PokemonState[];
  /** Índice em `team` do Pokémon ativo por posição. */
  active: Record<string, number>;
}

export interface BattleState {
  gen: Field<number>;
  tier: Field<string>;
  gametype: Field<string>;
  turn: number;
  started: boolean;
  weather: Field<string>;
  sides: Partial<Record<Side, SideState>>;
  winner: Field<string>;
  ended: boolean;
  tie: boolean;
  /** Linhas não reconhecidas pelo parser, preservadas para auditoria. */
  unknownLines: string[];
}

export function createBattleState(): BattleState {
  return {
    gen: unknownField(),
    tier: unknownField(),
    gametype: unknownField(),
    turn: 0,
    started: false,
    weather: unknownField(),
    sides: {},
    winner: unknownField(),
    ended: false,
    tie: false,
    unknownLines: [],
  };
}

export function cloneBattleState(state: BattleState): BattleState {
  return structuredClone(state);
}

function ensureSide(state: BattleState, side: Side): SideState {
  let s = state.sides[side];
  if (!s) {
    s = { side, name: unknownField(), teamSize: unknownField(), team: [], active: {} };
    state.sides[side] = s;
  }
  return s;
}

function newPokemon(side: Side, nickname: string, details: Details | undefined): PokemonState {
  const p: PokemonState = {
    side,
    nickname,
    species: unknownField(),
    level: unknownField(),
    gender: unknownField(),
    hp: unknownField(),
    status: unknownField(),
    item: unknownField(),
    ability: unknownField(),
    moves: [],
    boosts: {},
    active: false,
    fainted: false,
    inTeamPreview: false,
  };
  if (details) applyDetails(p, details);
  return p;
}

function applyDetails(p: PokemonState, d: Details): void {
  p.species = revealed(d.species);
  p.level = revealed(d.level);
  if (d.gender) p.gender = revealed(d.gender);
}

function applyHp(p: PokemonState, hp: HpStatus): void {
  p.hp = revealed({ current: hp.current, max: hp.max });
  // Ausência de status no protocolo significa "sem status persistente" (observado).
  p.status = revealed(hp.status ?? '');
  p.fainted = hp.fainted;
}

/** Localiza ou cria um Pokémon do lado. Identidade: apelido, depois espécie. */
function findOrCreate(
  state: BattleState,
  ref: PokemonRef,
  details?: Details,
): { side: SideState; index: number; pokemon: PokemonState } {
  const side = ensureSide(state, ref.side);
  let index = side.team.findIndex((p) => p.nickname === ref.name);
  if (index < 0 && details) {
    index = side.team.findIndex((p) => p.species.value === details.species);
  }
  if (index < 0) {
    side.team.push(newPokemon(ref.side, ref.name, details));
    index = side.team.length - 1;
  }
  const pokemon = side.team[index]!;
  if (details) applyDetails(pokemon, details);
  return { side, index, pokemon };
}

function activate(state: BattleState, ref: PokemonRef, details?: Details): PokemonState {
  const { side, index, pokemon } = findOrCreate(state, ref, details);
  const slot = ref.position ?? 'a';
  const previous = side.active[slot];
  if (previous !== undefined && previous !== index) {
    const old = side.team[previous];
    if (old) {
      old.active = false;
      old.boosts = {}; // trocar remove boosts
    }
  }
  side.active[slot] = index;
  pokemon.active = true;
  return pokemon;
}

/**
 * Aplica um evento do parser ao estado. Eventos sem efeito de estado
 * (chat, mensagens informativas) são apenas registrados quando desconhecidos.
 */
export function applyEvent(state: BattleState, event: BattleEvent): void {
  switch (event.type) {
    case 'gen':
      state.gen = revealed(event.gen);
      return;
    case 'tier':
      state.tier = revealed(event.tier);
      return;
    case 'gametype':
      state.gametype = revealed(event.gametype);
      return;
    case 'player':
      ensureSide(state, event.side).name = revealed(event.name);
      return;
    case 'teamsize':
      ensureSide(state, event.side).teamSize = revealed(event.size);
      return;
    case 'poke': {
      const side = ensureSide(state, event.side);
      const exists = side.team.some((p) => p.species.value === event.details.species);
      if (!exists) {
        const p = newPokemon(event.side, event.details.species, event.details);
        p.inTeamPreview = true;
        side.team.push(p);
      }
      return;
    }
    case 'start':
      state.started = true;
      return;
    case 'turn':
      state.turn = event.turn;
      return;
    case 'switch': {
      const p = activate(state, event.pokemon, event.details);
      applyHp(p, event.hp);
      return;
    }
    case 'detailschange': {
      const { pokemon } = findOrCreate(state, event.pokemon, event.details);
      if (event.hp) applyHp(pokemon, event.hp);
      return;
    }
    case 'move': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      if (!pokemon.moves.some((m) => m.name === event.move)) {
        pokemon.moves.push({ name: event.move, provenance: 'revealed' });
      }
      return;
    }
    case 'damage':
    case 'heal': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      applyHp(pokemon, event.hp);
      return;
    }
    case 'faint': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.fainted = true;
      pokemon.hp = revealed({ current: 0, max: pokemon.hp.value?.max ?? 100 });
      return;
    }
    case 'status': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.status = revealed(event.status);
      return;
    }
    case 'curestatus': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.status = revealed('');
      return;
    }
    case 'boost':
    case 'unboost': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      const delta = event.type === 'boost' ? event.amount : -event.amount;
      pokemon.boosts[event.stat] = (pokemon.boosts[event.stat] ?? 0) + delta;
      return;
    }
    case 'item': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.item = revealed(event.item);
      return;
    }
    case 'enditem': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.item = revealed(event.item);
      return;
    }
    case 'ability': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.ability = revealed(event.ability);
      return;
    }
    case 'sethp': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      const max = pokemon.hp.value?.max ?? event.hp;
      pokemon.hp = revealed({ current: event.hp, max });
      pokemon.fainted = event.hp === 0;
      return;
    }
    case 'formechange': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.species = revealed(event.species);
      if (event.hp) applyHp(pokemon, event.hp);
      return;
    }
    case 'replace': {
      const { pokemon } = findOrCreate(state, event.pokemon, event.details);
      applyHp(pokemon, event.hp);
      return;
    }
    case 'clearboost': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.boosts = {};
      return;
    }
    case 'clearallboost': {
      for (const side of Object.values(state.sides)) {
        for (const p of side?.team ?? []) p.boosts = {};
      }
      return;
    }
    case 'setboost': {
      const { pokemon } = findOrCreate(state, event.pokemon);
      pokemon.boosts[event.stat] = event.amount;
      return;
    }
    case 'cureteam': {
      const { side } = findOrCreate(state, event.pokemon);
      for (const p of side.team) p.status = revealed('');
      return;
    }
    case 'weather':
      state.weather = revealed(event.weather);
      return;
    case 'win':
      state.winner = revealed(event.winner);
      state.ended = true;
      return;
    case 'tie':
      state.tie = true;
      state.ended = true;
      return;
    case 'unknown':
      state.unknownLines.push(event.raw);
      return;
    case 'info':
    case 'chat':
      return;
    default:
      return;
  }
}

/** Aplica uma sequência de eventos e devolve o estado resultante. */
export function buildBattleState(events: Iterable<BattleEvent>): BattleState {
  const state = createBattleState();
  for (const event of events) applyEvent(state, event);
  return state;
}
