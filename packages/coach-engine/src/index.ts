/**
 * LIVE COACH — sugestão de jogada no turno. SOMENTE SUGERE.
 *
 * - Recebe linhas do protocolo (de um cliente que o próprio jogador controla).
 * - Mantém o estado observado com `applyEvent`.
 * - Em cada pedido de decisão do PRÓPRIO jogador (`|request|` com `active`),
 *   roda a busca de um turno e produz um `Advice`.
 *
 * Não há transporte nem método de envio nesta classe: ela não recebe socket e não
 * expõe nada que envie mensagens. Não automatiza ladder. Se o jogador quiser jogar
 * a sugestão, o próprio jogador a envia pelo cliente dele.
 */
import { parseLine } from '@coach/battle-parser';
import { applyEvent, createBattleState, type BattleState } from '@coach/battle-state';
import { getMove, randbatsPrior } from '@coach/data';
import { duelFromState, searchTurn, StateNotReadyError, type OpponentModel, type SearchReport } from '@coach/strategic-search';
import { Dex } from '@pkmn/dex';
import { chooseSwitch, type RequestPokemonLike } from './switch';
export { chooseSwitch, type SwitchChoice, type RequestPokemonLike } from './switch';

interface RequestMove {
  move: string;
  disabled?: boolean;
}

interface RequestPokemon {
  active?: boolean;
  condition?: string;
  item?: string;
  stats?: { spe?: number };
}

/** Subconjunto tipado do JSON de `|request|` que o coach usa. */
export interface DecisionRequest {
  wait?: boolean;
  teamPreview?: boolean;
  forceSwitch?: boolean[];
  active?: Array<{ moves: RequestMove[] }>;
  side?: { id?: string; pokemon?: RequestPokemon[] };
}

export type Advice =
  | {
      status: 'switch';
      turn: number;
      /** Posição 1-based no time do pedido (`switch N`). */
      slot: number;
      species: string;
      /** Heurística de troca (1 turno), NÃO busca. */
      score: number;
      notes: string[];
    }
  | {
      status: 'suggested';
      turn: number;
      /** Jogada sugerida: maior valor esperado no modo médio de dano. */
      move: string;
      /** Verdadeiro só se a mesma jogada vence nos três modos de dano. */
      robust: boolean;
      /** Valores esperados por golpe no modo médio. */
      values: Record<string, number>;
      /** Golpes deixados de fora (desabilitados, desconhecidos ou de status). */
      excluded: string[];
      /**
       * De onde vem a modelagem da resposta do adversário:
       * - 'prior de conjuntos': papéis da Random Battle gen 9 (possibilidades, não fato);
       * - 'observado': só golpes já revelados;
       * - 'nenhum': sem golpe conhecido. A busca não modela resposta; a sugestão vira só
       *   "maior dano" e deve ser lida com cautela.
       */
      opponentBasis: 'prior de conjuntos' | 'observado' | 'nenhum';
      /** Atalho: verdadeiro quando `opponentBasis !== 'nenhum'`. */
      opponentModelled: boolean;
      /** Suposições da busca e do estado. Sempre explícitas. */
      assumptions: string[];
      nodes: number;
      report: SearchReport;
    }
  | { status: 'skipped'; turn: number; reason: string };

function parseCondition(cond: string | undefined): { current: number; max: number } | undefined {
  if (!cond) return undefined;
  const m = /^(\d+)\/(\d+)/.exec(cond);
  if (!m) return undefined; // "0 fnt" ou formato inesperado: não inventa HP
  const current = Number(m[1]);
  const max = Number(m[2]);
  return max > 0 ? { current, max } : undefined;
}

/** Formatos cujo prior de conjuntos é válido: Random Battle gen 9 (dados do servidor). */
const RANDBATS_GEN9 = /^\[Gen 9\] (Unrated )?Random Battle$/;

function opponentPrior(state: BattleState, ourSide: string, gen: number) {
  if (gen !== 9 || !RANDBATS_GEN9.test(state.tier.value ?? '')) return undefined;
  const other = (Object.keys(state.sides) as Array<keyof typeof state.sides>).find((s) => s !== ourSide);
  const side = other ? state.sides[other] : undefined;
  const idx = side ? Object.values(side.active)[0] : undefined;
  const species = idx !== undefined ? side!.team[idx]?.species.value : undefined;
  if (!species) return undefined;
  const prior = randbatsPrior(species);
  if (!prior) return undefined;
  return prior.roles.map((r) => ({
    id: r.role,
    // Só golpes que o motor conhece; os demais são excluídos da hipótese.
    moves: r.moves.filter((m) => getMove(gen as 9, m) !== undefined),
  }));
}

function itemName(id: string | undefined): string | undefined {
  if (!id) return undefined;
  const info = Dex.items.get(id);
  return info.exists ? info.name : undefined;
}

export interface CoachOptions {
  /** Variante do modelo de resposta do adversário (avaliação). Padrão: 'worst'. */
  opponent?: OpponentModel;
}

export class CoachSession {
  private state: BattleState = createBattleState();
  private readonly opponentModel: OpponentModel;

  constructor(options: CoachOptions = {}) {
    this.opponentModel = options.opponent ?? 'worst';
  }

  private readonly advices: Advice[] = [];
  private lastRequestKey: string | null = null;

  /** Estado observado até agora (somente leitura para o chamador). */
  get battleState(): BattleState {
    return this.state;
  }

  get history(): readonly Advice[] {
    return this.advices;
  }

  /**
   * Processa uma linha do protocolo. Devolve o conselho gerado para este pedido,
   * se a linha for um pedido de decisão; caso contrário, `null`.
   */
  feed(line: string): Advice | null {
    if (line.startsWith('|request|')) {
      return this.onRequest(line.slice('|request|'.length));
    }
    applyEvent(this.state, parseLine(line));
    return null;
  }

  feedAll(lines: Iterable<string>): void {
    for (const line of lines) this.feed(line);
  }

  private onRequest(raw: string): Advice | null {
    let req: DecisionRequest;
    try {
      req = JSON.parse(raw || '{}') as DecisionRequest;
    } catch {
      return this.push({ status: 'skipped', turn: this.state.turn, reason: 'pedido ilegível' });
    }
    const turn = this.state.turn;
    if (req.wait) return null; // nada a decidir
    if (req.teamPreview) return this.push({ status: 'skipped', turn, reason: 'prévia de time: fora do escopo' });
    if (req.forceSwitch?.some(Boolean)) {
      const ourSideId = (req.side?.id ?? 'p1') as 'p1' | 'p2';
      const choice = chooseSwitch(this.state, ourSideId, (req.side?.pokemon ?? []) as RequestPokemonLike[]);
      if (!choice) return this.push({ status: 'skipped', turn, reason: 'troca forçada sem alternativa calculável' });
      return this.push({ status: 'switch', turn, slot: choice.slot, species: choice.species, score: choice.score, notes: choice.notes });
    }
    if (!req.active || req.active.length === 0) {
      return this.push({ status: 'skipped', turn, reason: 'sem Pokémon ativo no pedido' });
    }

    // Evita repetir conselho para o mesmo pedido (o servidor pode reenviar).
    const key = `${turn}|${raw}`;
    if (key === this.lastRequestKey) return null;
    this.lastRequestKey = key;

    const gen = this.state.gen.value;
    if (!gen) return this.push({ status: 'skipped', turn, reason: 'geração ainda não observada' });

    const ourSide = req.side?.id ?? 'p1';
    const ourPokemon = req.side?.pokemon?.find((p) => p.active);
    const excluded: string[] = [];
    const usable: string[] = [];
    for (const m of req.active[0]!.moves) {
      if (m.disabled) {
        excluded.push(`${m.move} (desabilitado)`);
        continue;
      }
      const info = getMove(gen, m.move);
      if (!info) {
        excluded.push(`${m.move} (fora do banco de dados)`);
        continue;
      }
      if (info.category === 'Status') {
        excluded.push(`${m.move} (golpe de status: sem efeito modelado)`);
        continue;
      }
      usable.push(m.move);
    }
    if (usable.length === 0) {
      return this.push({ status: 'skipped', turn, reason: 'nenhum golpe ofensivo utilizável' });
    }

    // Qualquer falha de cálculo vira um pulo explícito. Nunca derruba o fluxo ao vivo
    // (o cliente do jogador continua recebendo mensagens).
    const roles = opponentPrior(this.state, ourSide, gen);
    let input;
    try {
      input = duelFromState(this.state, {
        us: ourSide as 'p1' | 'p2' | 'p3' | 'p4',
        ourMoves: usable,
        ...(parseCondition(ourPokemon?.condition)
          ? { ourHpFraction: parseCondition(ourPokemon?.condition)!.current / parseCondition(ourPokemon?.condition)!.max }
          : {}),
        ...(ourPokemon?.stats?.spe !== undefined ? { ourExactSpeed: ourPokemon.stats.spe } : {}),
        ...(itemName(ourPokemon?.item) ? { ourItem: itemName(ourPokemon?.item)! } : {}),
        ...(roles ? { opponentRoles: roles } : {}),
      });
    } catch (err) {
      const why = err instanceof StateNotReadyError ? err.message : `cálculo indisponível: ${(err as Error).message}`;
      return this.push({ status: 'skipped', turn, reason: why });
    }

    let report: SearchReport;
    try {
      report = searchTurn(input.input, { opponent: this.opponentModel });
    } catch (err) {
      return this.push({ status: 'skipped', turn, reason: `busca indisponível: ${(err as Error).message}` });
    }
    const mid = report.decisions.mid;
    const modelled = input.input.hypotheses.some((h) => h.moves.length > 0);
    const opponentBasis: 'prior de conjuntos' | 'observado' | 'nenhum' = !modelled
      ? 'nenhum'
      : roles
        ? 'prior de conjuntos'
        : 'observado';
    const opponentModelled = opponentBasis !== 'nenhum';
    const advice: Advice = {
      status: 'suggested',
      turn,
      move: mid.best,
      robust: report.robustBest !== null,
      values: mid.values,
      excluded,
      opponentBasis,
      opponentModelled,
      assumptions: [...input.assumptions, ...report.assumptions],
      nodes: report.nodes,
      report,
    };
    return this.push(advice);
  }

  private push(a: Advice): Advice {
    this.advices.push(a);
    return a;
  }
}
