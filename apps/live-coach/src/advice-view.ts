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
  if (a.status === 'skipped') {
    return { key: `s${index}`, turn: a.turn, headline: 'Sem sugestão', tone: 'skipped', details: [a.reason] };
  }
  const ranked = Object.entries(a.values).sort((x, y) => y[1] - x[1]);
  const details = [
    ...ranked.map(([name, v]) => `${name}: valor esperado ${v.toFixed(2)}`),
    ...(a.excluded.length ? [`Fora da análise: ${a.excluded.join('; ')}`] : []),
    ...(!a.opponentModelled ? ['Adversário sem golpe observado: sugestão só por dano, confiança baixa'] : []),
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
