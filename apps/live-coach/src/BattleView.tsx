import type { BattleView, FieldView } from './view-model';
import { provenanceLabel } from './view-model';

/** Rótulo visual de proveniência. Cor e texto, nunca só cor. */
function Badge({ field }: { field: FieldView }) {
  return (
    <span className={`badge badge-${field.provenance}`} title={`Origem: ${provenanceLabel(field.provenance)}`}>
      {provenanceLabel(field.provenance)}
    </span>
  );
}

function FieldRow({ field }: { field: FieldView }) {
  return (
    <li>
      <span className="field-label">{field.label}:</span> <span>{field.value}</span> <Badge field={field} />
    </li>
  );
}

export function BattleViewPanel({ view }: { view: BattleView }) {
  return (
    <div className="battle">
      <section>
        <h2>Partida {view.ended ? '(encerrada)' : '(em andamento)'}</h2>
        <ul className="fields">
          {view.header.map((f) => (
            <FieldRow key={f.label} field={f} />
          ))}
        </ul>
        <p className="summary">
          Campos: {view.counts.revealed} revelados, {view.counts.inferred} inferidos,{' '}
          {view.counts.unknown} desconhecidos. Linhas não reconhecidas: {view.unknownLines}.
        </p>
      </section>
      {view.sides.map((side) => (
        <section key={side.side} className="side">
          <h2>
            {side.side} — {side.name}
          </h2>
          {side.pokemon.map((p) => (
            <article key={p.nickname} className={p.fainted ? 'pokemon fainted' : 'pokemon'}>
              <h3>
                {p.nickname}
                {p.active ? ' (ativo)' : ''}
                {p.fainted ? ' — desmaiado' : ''}
              </h3>
              <ul className="fields">
                {p.fields.map((f) => (
                  <FieldRow key={f.label} field={f} />
                ))}
              </ul>
              {p.moves.length > 0 && <p>Golpes observados: {p.moves.join(', ')}</p>}
            </article>
          ))}
        </section>
      ))}
      <p className="readonly-note">
        Modo somente leitura. Esta tela não envia decisões e não recomenda jogadas nesta fase.
      </p>
    </div>
  );
}
