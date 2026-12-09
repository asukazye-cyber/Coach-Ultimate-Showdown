/**
 * Parser do protocolo de batalha do Pokémon Showdown.
 *
 * Escopo desta versão: um subconjunto documentado de mensagens. Linhas não
 * reconhecidas NÃO são descartadas: viram `{ type: 'unknown' }` com o texto
 * original, para que nenhuma informação seja perdida silenciosamente.
 *
 * Referência de formato: linhas começam com `|`, campos separados por `|`.
 */

export type Side = 'p1' | 'p2' | 'p3' | 'p4';

/** Identificador de Pokémon em campo, ex.: `p1a: Pikachu`. */
export interface PokemonRef {
  side: Side;
  /** Posição em campo ('a', 'b', ...). Ausente em mensagens de time (ex.: `|poke|`). */
  position?: string;
  /** Nome/apelido exibido no protocolo. */
  name: string;
  raw: string;
}

export interface Details {
  species: string;
  level: number;
  gender?: 'M' | 'F';
  shiny?: boolean;
  /** Campo bruto completo, preservado para inspeção. */
  raw: string;
}

export interface HpStatus {
  /** HP atual; 0 quando desmaiado. */
  current: number;
  /** HP máximo; 100 quando a informação vem em porcentagem. */
  max: number;
  /** Status persistente (ex.: `par`, `brn`), se presente. */
  status?: string;
  /** Verdadeiro se o protocolo indicou desmaio (`fnt`). */
  fainted: boolean;
  raw: string;
}

export type BattleEvent =
  | { type: 'gen'; gen: number }
  | { type: 'tier'; tier: string }
  | { type: 'gametype'; gametype: string }
  | { type: 'player'; side: Side; name: string; avatar?: string }
  | { type: 'teamsize'; side: Side; size: number }
  | { type: 'poke'; side: Side; details: Details; item: boolean }
  | { type: 'teampreview' }
  | { type: 'clearpoke' }
  | { type: 'start' }
  | { type: 'turn'; turn: number }
  | { type: 'switch'; pokemon: PokemonRef; details: Details; hp: HpStatus; drag: boolean }
  /** Mudança de forma (ex.: Mimikyu-Busted). `hp` é opcional no protocolo. */
  | { type: 'detailschange'; pokemon: PokemonRef; details: Details; hp?: HpStatus }
  | { type: 'move'; pokemon: PokemonRef; move: string; target?: PokemonRef; raw: string }
  | { type: 'cant'; pokemon: PokemonRef; reason: string; move?: string }
  | { type: 'faint'; pokemon: PokemonRef }
  | { type: 'damage'; pokemon: PokemonRef; hp: HpStatus }
  | { type: 'heal'; pokemon: PokemonRef; hp: HpStatus }
  | { type: 'status'; pokemon: PokemonRef; status: string }
  | { type: 'curestatus'; pokemon: PokemonRef; status: string }
  | { type: 'boost'; pokemon: PokemonRef; stat: string; amount: number }
  | { type: 'unboost'; pokemon: PokemonRef; stat: string; amount: number }
  | { type: 'item'; pokemon: PokemonRef; item: string }
  | { type: 'enditem'; pokemon: PokemonRef; item: string }
  | { type: 'ability'; pokemon: PokemonRef; ability: string }
  | { type: 'sethp'; pokemon: PokemonRef; hp: number }
  | { type: 'formechange'; pokemon: PokemonRef; species: string; hp?: HpStatus }
  | { type: 'replace'; pokemon: PokemonRef; details: Details; hp: HpStatus }
  | { type: 'clearboost'; pokemon: PokemonRef }
  | { type: 'clearallboost' }
  | { type: 'setboost'; pokemon: PokemonRef; stat: string; amount: number }
  | { type: 'cureteam'; pokemon: PokemonRef }
  | { type: 'weather'; weather: string }
  | { type: 'win'; winner: string }
  | { type: 'tie' }
  | { type: 'chat'; raw: string }
  /**
   * Mensagem reconhecida como protocolo válido, porém sem efeito modelado
   * nesta versão (ex.: `-crit`, `-resisted`, `upkeep`). Não é "desconhecida".
   */
  | { type: 'info'; kind: string; raw: string }
  | { type: 'unknown'; raw: string };

/** Mensagens válidas que não alteram o estado modelado nesta versão. */
const INFO_COMMANDS = new Set([
  // Sem efeito modelado nesta versão (lista oficial: sim/SIM-PROTOCOL.md).
  '',
  'upkeep',
  'init',
  'title',
  'deinit',
  'rated',
  'rule',
  'inactive',
  'inactiveoff',
  'error',
  'j',
  'l',
  'request',
  'html',
  'raw',
  'uhtml',
  'message',
  'bigerror',
  'seed',
  '-activate',
  '-anim',
  '-block',
  '-burst',
  '-center',
  '-clearnegativeboost',
  '-clearpositiveboost',
  '-combine',
  '-copyboost',
  '-crit',
  '-endability',
  '-end',
  '-fail',
  '-fieldactivate',
  '-fieldend',
  '-fieldstart',
  '-hint',
  '-hitcount',
  '-immune',
  '-invertboost',
  '-mega',
  '-message',
  '-miss',
  '-mustrecharge',
  '-nothing',
  '-notarget',
  '-prepare',
  '-primal',
  '-resisted',
  '-sideend',
  '-sidestart',
  '-singlemove',
  '-singleturn',
  '-start',
  '-supereffective',
  '-swapboost',
  '-swapsideconditions',
  '-transform',
  '-waiting',
  '-zbroken',
  '-zpower',
  'swap',
]);

const SIDE_RE = /^(p[1-4])([a-z])?:\s?(.*)$/;

/** Divide `p1a: Pikachu` em lado, posição e nome. Retorna undefined se inválido. */
export function parsePokemonRef(raw: string): PokemonRef | undefined {
  const m = SIDE_RE.exec(raw.trim());
  if (!m) return undefined;
  const side = m[1] as Side;
  const position = m[2];
  const name = (m[3] ?? '').trim();
  const ref: PokemonRef = { side, name, raw };
  if (position !== undefined) ref.position = position;
  return ref;
}

/** Interpreta `Pikachu, L50, M, shiny` (campo DETAILS). */
export function parseDetails(raw: string): Details {
  const parts = raw.split(',').map((s) => s.trim());
  const species = parts[0] ?? '';
  const details: Details = { species, level: 100, raw };
  for (const part of parts.slice(1)) {
    if (/^L\d+$/.test(part)) details.level = Number(part.slice(1));
    else if (part === 'M' || part === 'F') details.gender = part;
    else if (part === 'shiny') details.shiny = true;
  }
  return details;
}

/** Interpreta `48/100 par`, `0 fnt`, `100/100` ou `73/100`. */
export function parseHpStatus(raw: string): HpStatus {
  const [hpPart = '', ...rest] = raw.trim().split(/\s+/);
  const status = rest.find((s) => s !== 'fnt' && s.length > 0);
  const fainted = rest.includes('fnt') || hpPart === '0';
  const hpMatch = /^(\d+)(?:\/(\d+))?$/.exec(hpPart);
  const hp: HpStatus = {
    current: hpMatch ? Number(hpMatch[1]) : 0,
    max: hpMatch && hpMatch[2] !== undefined ? Number(hpMatch[2]) : 100,
    fainted,
    raw,
  };
  if (status !== undefined) hp.status = status;
  return hp;
}

function ref(field: string | undefined): PokemonRef | undefined {
  return field === undefined ? undefined : parsePokemonRef(field);
}

/** Converte uma única linha de protocolo em evento tipado. */
export function parseLine(line: string): BattleEvent {
  if (!line.startsWith('|')) return { type: 'unknown', raw: line };
  const f = line.slice(1).split('|');
  const cmd = f[0] ?? '';
  const unknown: BattleEvent = { type: 'unknown', raw: line };

  switch (cmd) {
    case 'gen':
      return { type: 'gen', gen: Number(f[1]) };
    case 'tier':
      return { type: 'tier', tier: f[1] ?? '' };
    case 'gametype':
      return { type: 'gametype', gametype: f[1] ?? '' };
    case 'player': {
      const side = f[1] as Side | undefined;
      if (!side) return unknown;
      const event: BattleEvent = { type: 'player', side, name: f[2] ?? '' };
      if (f[3]) event.avatar = f[3];
      return event;
    }
    case 'teamsize': {
      const side = f[1] as Side | undefined;
      if (!side) return unknown;
      return { type: 'teamsize', side, size: Number(f[2]) };
    }
    case 'poke': {
      const side = f[1] as Side | undefined;
      if (!side || f[2] === undefined) return unknown;
      return { type: 'poke', side, details: parseDetails(f[2]), item: f[3] === 'item' };
    }
    case 'teampreview':
      return { type: 'teampreview' };
    case 'clearpoke':
      return { type: 'clearpoke' };
    case 'start':
      return { type: 'start' };
    case 'turn':
      return { type: 'turn', turn: Number(f[1]) };
    case 'switch':
    case 'drag': {
      const pokemon = ref(f[1]);
      if (!pokemon || f[2] === undefined || f[3] === undefined) return unknown;
      return {
        type: 'switch',
        pokemon,
        details: parseDetails(f[2]),
        hp: parseHpStatus(f[3]),
        drag: cmd === 'drag',
      };
    }
    case '-sethp': {
      const pokemon = ref(f[1]);
      const hp = Number(f[2]);
      return pokemon && Number.isFinite(hp) ? { type: 'sethp', pokemon, hp } : unknown;
    }
    case '-formechange': {
      const pokemon = ref(f[1]);
      if (!pokemon || !f[2]) return unknown;
      const event: BattleEvent = { type: 'formechange', pokemon, species: f[2] };
      if (f[3]) event.hp = parseHpStatus(f[3]);
      return event;
    }
    case 'replace': {
      const pokemon = ref(f[1]);
      if (!pokemon || f[2] === undefined || f[3] === undefined) return unknown;
      return { type: 'replace', pokemon, details: parseDetails(f[2]), hp: parseHpStatus(f[3]) };
    }
    case '-clearboost': {
      const pokemon = ref(f[1]);
      return pokemon ? { type: 'clearboost', pokemon } : unknown;
    }
    case '-clearallboost':
      return { type: 'clearallboost' };
    case '-setboost': {
      const pokemon = ref(f[1]);
      if (!pokemon || !f[2]) return unknown;
      return { type: 'setboost', pokemon, stat: f[2], amount: Number(f[3]) };
    }
    case '-cureteam': {
      const pokemon = ref(f[1]);
      return pokemon ? { type: 'cureteam', pokemon } : unknown;
    }
    case 'detailschange': {
      const pokemon = ref(f[1]);
      if (!pokemon || f[2] === undefined) return unknown;
      const event: BattleEvent = { type: 'detailschange', pokemon, details: parseDetails(f[2]) };
      if (f[3]) event.hp = parseHpStatus(f[3]);
      return event;
    }
    case 'move': {
      const pokemon = ref(f[1]);
      if (!pokemon || f[2] === undefined) return unknown;
      const event: BattleEvent = { type: 'move', pokemon, move: f[2], raw: line };
      const target = ref(f[3]);
      if (target) event.target = target;
      return event;
    }
    case 'cant': {
      const pokemon = ref(f[1]);
      if (!pokemon) return unknown;
      const event: BattleEvent = { type: 'cant', pokemon, reason: f[2] ?? '' };
      if (f[3]) event.move = f[3];
      return event;
    }
    case 'faint': {
      const pokemon = ref(f[1]);
      return pokemon ? { type: 'faint', pokemon } : unknown;
    }
    case '-damage':
    case '-heal': {
      const pokemon = ref(f[1]);
      if (!pokemon || f[2] === undefined) return unknown;
      const hp = parseHpStatus(f[2]);
      return cmd === '-damage' ? { type: 'damage', pokemon, hp } : { type: 'heal', pokemon, hp };
    }
    case '-status': {
      const pokemon = ref(f[1]);
      return pokemon && f[2] ? { type: 'status', pokemon, status: f[2] } : unknown;
    }
    case '-curestatus': {
      const pokemon = ref(f[1]);
      return pokemon && f[2] ? { type: 'curestatus', pokemon, status: f[2] } : unknown;
    }
    case '-boost':
    case '-unboost': {
      const pokemon = ref(f[1]);
      if (!pokemon || !f[2]) return unknown;
      const amount = Number(f[3]);
      const base = { pokemon, stat: f[2], amount };
      return cmd === '-boost' ? { type: 'boost', ...base } : { type: 'unboost', ...base };
    }
    case '-item': {
      const pokemon = ref(f[1]);
      return pokemon && f[2] ? { type: 'item', pokemon, item: f[2] } : unknown;
    }
    case '-enditem': {
      const pokemon = ref(f[1]);
      return pokemon && f[2] ? { type: 'enditem', pokemon, item: f[2] } : unknown;
    }
    case '-ability': {
      const pokemon = ref(f[1]);
      return pokemon && f[2] ? { type: 'ability', pokemon, ability: f[2] } : unknown;
    }
    case '-weather': {
      return f[1] !== undefined ? { type: 'weather', weather: f[1] } : unknown;
    }
    case 'win':
      return { type: 'win', winner: f[1] ?? '' };
    case 'tie':
      return { type: 'tie' };
    case 'c':
    case 'c:':
    case 'chat':
      return { type: 'chat', raw: line };
    default:
      return INFO_COMMANDS.has(cmd) ? { type: 'info', kind: cmd, raw: line } : unknown;
  }
}

/**
 * Converte um bloco de protocolo (várias linhas) em eventos.
 * Linhas vazias e a linha de timestamp `|t:|` são ignoradas.
 */
export function parseLog(log: string): BattleEvent[] {
  const events: BattleEvent[] = [];
  for (const line of log.split('\n')) {
    if (line.length === 0 || line.startsWith('|t:|')) continue;
    events.push(parseLine(line));
  }
  return events;
}
