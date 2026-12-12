import type { AdviceRow } from './advice-view';

const TONE_LABEL: Record<AdviceRow['tone'], string> = {
  suggested: 'sugestão',
  weak: 'confiança baixa',
  skipped: 'sem sugestão',
};

/** Painel de sugestões. Somente leitura: sem botões, sem envio. */
export function AdvicePanel({ rows }: { rows: AdviceRow[] }) {
  return (
    <section className="advice">
      <h2>Sugestões do coach (somente leitura)</h2>
      <p>
        Sugestões para o próprio jogador. Nada é enviado ao servidor: a jogada é escolhida e
        enviada pelo cliente do jogador.
      </p>
      {rows.length === 0 ? <p>Nenhum pedido de decisão neste log.</p> : null}
      <ol className="advice-list">
        {rows.map((r) => (
          <li key={r.key} className={`advice-${r.tone}`}>
            <strong>Turno {r.turn}</strong> — {r.headline}{' '}
            <span className="advice-tag">[{TONE_LABEL[r.tone]}]</span>
            <ul>
              {r.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
