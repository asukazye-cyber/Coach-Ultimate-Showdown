/**
 * Visualização das sugestões do coach. Somente leitura: nenhuma função aqui envia
 * algo ao servidor. Só transforma `Advice` em linhas para a tela.
 */
import { CoachSession, type Advice } from '@coach/coach-engine';

export interface AdviceRow {
  key: string;
  turn: number;
  headline: string;
  tone: 'suggested' | 'weak' | 'skipped';
  details: string[];
}

function rowFor(a: Advice, index: number): AdviceRow {
  if (a.status === 'switch') {
    if (a.basis === 'busca de um turno') {
      return {
        key: `w${index}`,
        turn: a.turn,
        headline: `Trocar para ${a.species} (busca de um turno)`,
        tone: 'suggested',
        details: [
          `Valor da troca: ${a.score.toFixed(2)} × melhor golpe: ${(a.bestMoveValue ?? 0).toFixed(2)} (modo médio)`,
          ...a.notes,
          'Valor esperado de um turno, com a resposta do adversário modelada; não é busca multi-turno',
        ],
      };
    }
    return {
      key: `w${index}`,
      turn: a.turn,
      headline: `Trocar para ${a.species} (heurística, não busca)`,
      tone: 'weak',
      details: [
        `Pontuação da troca: ${a.score.toFixed(1)} (ataque × HP − ameaça, em % do HP)`,
        ...a.notes,
        'Troca forçada: escolha por heurística de 1 turno, sem busca',
      ],
    };
  }
  if (a.status === 'skipped') {
    return { key: `s${index}`, turn: a.turn, headline: 'Sem sugestão', tone: 'skipped', details: [a.reason] };
  }
  const basisLine =
    a.opponentBasis === 'prior de conjuntos'
      ? 'Adversário: prior de conjuntos da Random Battle (possibilidades, não observado)'
      : a.opponentBasis === 'observado'
        ? 'Adversário: golpes observados'
        : 'Adversário sem golpe conhecido: sugestão só por dano, confiança baixa';
  const ranked = Object.entries(a.values).sort((x, y) => y[1] - x[1]);
  const details = [
    basisLine,
    ...ranked.map(([name, v]) => `${name}: valor esperado ${v.toFixed(2)}`),
    ...(a.excluded.length ? [`Fora da análise: ${a.excluded.join('; ')}`] : []),
    ...(!a.robust ? ['Sem decisão robusta: a melhor jogada muda entre os cenários de dano'] : []),
    ...a.assumptions.map((s) => `Suposição: ${s}`),
  ];
  const weak = !a.opponentModelled || !a.robust;
  return {
    key: `g${index}`,
    turn: a.turn,
    headline: `Sugestão: ${a.move}${weak ? ' (confiança baixa)' : ''}`,
    tone: weak ? 'weak' : 'suggested',
    details,
  };
}

/** Roda o coach sobre um log inteiro e devolve as linhas da tela. */
export function adviceRowsFromLog(text: string): AdviceRow[] {
  const session = new CoachSession();
  session.feedAll(text.split('\n'));
  return session.history.map((a, i) => rowFor(a, i));
}
