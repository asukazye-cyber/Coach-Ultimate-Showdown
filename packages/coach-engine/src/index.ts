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
import type { Combatant } from '@coach/damage-engine';
import {
  duelFromState,
  searchTurn,
  StateNotReadyError,
  type OpponentModel,
  type SearchReport,
  type SwitchCandidate,
} from '@coach/strategic-search';
import { Dex } from '@pkmn/dex';
import { chooseSwitch, type RequestPokemonLike } from './switch';
export { chooseSwitch, type SwitchChoice, type RequestPokemonLike } from './switch';

interface RequestMove {
  move: string;
  disabled?: boolean;
}

interface RequestPokemon {
  active?: boolean;
  details?: string;
  condition?: string;
  item?: string;
  ability?: string;
  moves?: string[];
  stats?: { spe?: number };
}

/** Subconjunto tipado do JSON de `|request|` que o coach usa. */
export interface DecisionRequest {
  wait?: boolean;
  teamPreview?: boolean;
  forceSwitch?: boolean[];
  active?: Array<{ moves: RequestMove[]; trapped?: boolean; maybeTrapped?: boolean }>;
  side?: { id?: string; pokemon?: RequestPokemon[] };
}

export type Advice =
  | {
      status: 'switch';
      turn: number;
      /** Posição 1-based no time do pedido (`switch N`). */
      slot: number;
      species: string;
      /**
       * De onde vem a escolha:
       * - 'heurística de troca forçada': o Pokémon caiu; escolha de 1 turno, sem busca;
       * - 'busca de um turno': troca voluntária com valor maior que o melhor golpe.
       */
      basis: 'heurística de troca forçada' | 'busca de um turno';
      /** Forçada: pontuação da heurística. Voluntária: valor esperado (modo médio). */
      score: number;
      /** Voluntária: valor esperado do melhor golpe, para comparação. */
      bestMoveValue?: number;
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
  /**
   * Trocas voluntárias pela busca de um turno. Padrão: desligado. Medido em
   * docs/phase-4.md: com trocas, a validação caiu (45/100 vs 54/100 sem trocas,
   * intervalos sobrepostos) e o coach trocou ~6 vezes por partida.
   */
  voluntarySwitches?: boolean;
}

export class CoachSession {
  private state: BattleState = createBattleState();
  private readonly opponentModel: OpponentModel;
  private readonly voluntarySwitches: boolean;

  constructor(options: CoachOptions = {}) {
    this.opponentModel = options.opponent ?? 'worst';
    this.voluntarySwitches = options.voluntarySwitches ?? false;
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
      return this.push({
        status: 'switch',
        turn,
        slot: choice.slot,
        species: choice.species,
        basis: 'heurística de troca forçada',
        score: choice.score,
        notes: choice.notes,
      });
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

    const candidates = this.voluntarySwitches ? switchCandidates(req) : [];
    let report: SearchReport;
    try {
      report = searchTurn(input.input, { opponent: this.opponentModel, switches: candidates });
    } catch (err) {
      return this.push({ status: 'skipped', turn, reason: `busca indisponível: ${(err as Error).message}` });
    }
    const mid = report.decisions.mid;
    // Troca voluntária só vence o melhor golpe se tiver valor esperado maior (modo médio).
    const switchEntries = Object.entries(report.switches.mid);
    if (switchEntries.length > 0) {
      const [bestKey, bestSwitch] = switchEntries.reduce((a, b) => (b[1] > a[1] ? b : a));
      const bestMoveValue = mid.values[mid.best]!;
      if (bestSwitch > bestMoveValue) {
        const cand = candidates.find((c) => c.key === bestKey)!;
        const slot = Number(bestKey.split(':')[1]);
        return this.push({
          status: 'switch',
          turn,
          slot,
          species: cand.side.combatant.species,
          basis: 'busca de um turno',
          score: bestSwitch,
          bestMoveValue,
          notes: [
            `Troca vale ${bestSwitch.toFixed(2)} contra ${bestMoveValue.toFixed(2)} do melhor golpe (${mid.best})`,
            'Troca gasta o turno: o adversário age contra quem entra e não levamos dano',
          ],
        });
      }
    }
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

/**
 * Trocas voluntárias candidatas: Pokémon do próprio time, não ativo, não desmaiado.
 * Nenhuma se o ativo estiver preso (o servidor não permite trocar).
 */
function switchCandidates(req: DecisionRequest): SwitchCandidate[] {
  if (req.active?.[0]?.trapped || req.active?.[0]?.maybeTrapped) return [];
  const team = req.side?.pokemon ?? [];
  const out: SwitchCandidate[] = [];
  team.forEach((p, i) => {
    if (p.active) return;
    const hp = parseCondition(p.condition);
    if (!hp || hp.current <= 0) return; // desmaiado ou formato desconhecido
    const [name, levelPart] = (p.details ?? '').split(',').map((x) => x.trim());
    if (!name) return;
    const lm = /^L(\d+)/.exec(levelPart ?? '');
    const level = lm ? Number(lm[1]) : 50;
    const item = itemName(p.item);
    const abil = p.ability ? Dex.abilities.get(p.ability) : undefined;
    const combatant: Combatant = {
      species: name,
      level,
      ...(item ? { item, revealedItem: true } : {}),
      ...(abil?.exists ? { ability: abil.name } : {}),
    };
    out.push({
      key: `switch:${i + 1}`,
      side: {
        combatant,
        hp: hp.current / hp.max,
        moves: p.moves ?? [],
        speed: { species: name, level, ...(p.stats?.spe !== undefined ? { exactSpeed: p.stats.spe } : {}) },
      },
    });
  });
  return out;
}
