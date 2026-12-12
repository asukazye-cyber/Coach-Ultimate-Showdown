import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdvicePanel } from '../src/AdvicePanel';
import { adviceRowsFromLog } from '../src/advice-view';

const LOG = readFileSync(resolve(__dirname, '../../../fixtures/live-local/battle-gen9randombattle-2.log'), 'utf8');

describe('sugestões do coach na interface (somente leitura)', () => {
  const rows = adviceRowsFromLog(LOG);

  it('uma linha por pedido de decisão ou pulo (espera não aparece)', () => {
    const nonWait = LOG.split('\n').filter((l) => l.startsWith('|request|')).filter((l) => !l.includes('"wait":true')).length;
    expect(rows).toHaveLength(nonWait);
  });

  it('turno 1 usa prior de conjuntos, e a tela diz que não é observado', () => {
    const first = rows.find((r) => r.turn === 1)!;
    expect(first.tone).toBe('suggested');
    expect(first.details[0]).toContain('prior de conjuntos');
    expect(first.details[0]).toContain('não observado');
  });

  it('sem prior e sem golpe observado, a linha continua com confiança baixa', () => {
    const rowsNoTier = adviceRowsFromLog(LOG.replace('|tier|[Gen 9] Random Battle', '|tier|Outro formato'));
    const first = rowsNoTier.find((r) => r.turn === 1)!;
    expect(first.tone).toBe('weak');
    expect(first.details[0]).toContain('confiança baixa');
  });

  it('trocas forçadas aparecem como troca por heurística, nunca como jogada', () => {
    const forced = rows.filter((r) => r.headline.includes('heurística, não busca'));
    expect(forced.length).toBe(5);
    expect(forced.every((r) => r.tone === 'weak')).toBe(true);
    expect(forced.every((r) => r.details.some((d) => d.includes('heurística')))).toBe(true);
  });

  it('trocas voluntárias aparecem como busca de um turno, nunca como heurística', () => {
    const voluntary = rows.filter((r) => r.headline.includes('busca de um turno'));
    for (const r of voluntary) {
      expect(r.tone).toBe('suggested');
      expect(r.details.some((d) => d.includes('heurística'))).toBe(false);
    }
  });

  it('o painel renderiza sem botões e declara que nada é enviado', () => {
    const html = renderToStaticMarkup(<AdvicePanel rows={rows} />);
    expect(html).toContain('somente leitura');
    expect(html).toContain('Nada é enviado');
    expect(html).not.toMatch(/<button/i);
    expect(html).toContain('Sugestão:');
  });

  it('painel vazio informa que não há pedido de decisão', () => {
    const html = renderToStaticMarkup(<AdvicePanel rows={[]} />);
    expect(html).toContain('Nenhum pedido de decisão');
  });
});
