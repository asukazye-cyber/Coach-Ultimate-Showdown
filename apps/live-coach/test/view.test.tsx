import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { BattleViewPanel } from '../src/BattleView';
import { viewFromLog, toBattleView } from '../src/view-model';
import { buildBattleState, createBattleState } from '@coach/battle-state';

const LOG = readFileSync(resolve(__dirname, '../../../fixtures/live-local/battle-gen9randombattle-2.log'), 'utf8');

describe('visualização somente leitura', () => {
  it('mostra o vencedor com proveniência revelada e a partida encerrada', () => {
    const v = viewFromLog(LOG);
    expect(v.ended).toBe(true);
    const winner = v.header.find((f) => f.label === 'Vencedor');
    expect(winner).toMatchObject({ value: 'BotA', provenance: 'revealed' });
  });

  it('campos não observados aparecem como desconhecidos, não como valor inventado', () => {
    const v = viewFromLog('|gen|9\n|player|p1|A\n|player|p2|B\n|poke|p2|Gengar, L50, M|\n');
    const gengar = v.sides.find((s) => s.side === 'p2')!.pokemon[0]!;
    const item = gengar.fields.find((f) => f.label === 'Item')!;
    expect(item).toMatchObject({ value: '—', provenance: 'unknown' });
    const html = renderToStaticMarkup(<BattleViewPanel view={v} />);
    expect(html).toContain('desconhecido');
  });

  it('contadores de proveniência batem com os campos exibidos', () => {
    const v = viewFromLog(LOG);
    const total = v.counts.revealed + v.counts.inferred + v.counts.unknown;
    const fields = [...v.header, ...v.sides.flatMap((s) => s.pokemon.flatMap((p) => p.fields))];
    expect(total).toBe(fields.length);
    expect(v.counts.inferred).toBe(0); // nenhum modelo de inferência nesta fase
  });

  it('é somente leitura: não há controles de decisão no HTML', () => {
    const html = renderToStaticMarkup(<BattleViewPanel view={viewFromLog(LOG)} />);
    expect(html).not.toMatch(/<button/i);
    expect(html).not.toMatch(/\/choose|\/move|\/switch/);
    expect(html).toContain('somente leitura');
  });

  it('informa linhas não reconhecidas em vez de ocultá-las', () => {
    const v = toBattleView({ ...createBattleState(), unknownLines: ['|x|y', '|z|w'] });
    expect(v.unknownLines).toBe(2);
    expect(renderToStaticMarkup(<BattleViewPanel view={v} />)).toContain('Linhas não reconhecidas: 2');
  });

  it('renderiza a partida real completa sem erro', () => {
    const html = renderToStaticMarkup(<BattleViewPanel view={viewFromLog(LOG)} />);
    expect(html).toContain('BotA');
    expect(html).toContain('BotB');
    expect(buildBattleState([]).ended).toBe(false);
  });
});
