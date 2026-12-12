import { describe, expect, it } from 'vitest';
import { Generations, Pokemon } from '@smogon/calc';
import { getSpecies } from '@coach/data';
import { moveFirst, speedRange, stageMultiplier, statFormula } from '../src/index';

describe('fórmula de velocidade', () => {
  it('Garchomp Jolly 252 Spe = 169 (cálculo manual: ⌊(⌊298·50/100⌋+5)·1,1⌋)', () => {
    expect(statFormula(102, 50, 31, 252, 1.1)).toBe(169);
  });

  it('concorda com @smogon/calc em vários casos (espécie, natureza, EV, nível)', () => {
    const g = Generations.get(9);
    const cases: [string, number, string, number, number][] = [
      ['Garchomp', 50, 'Jolly', 252, 1.1],
      ['Pikachu', 50, 'Timid', 252, 1.1],
      ['Blissey', 50, 'Serious', 0, 1],
      ['Gengar', 100, 'Modest', 4, 1],
      ['Dragapult', 50, 'Adamant', 252, 1], // Adamant não altera Speed (+Atk, -SpA)
      ['Amoonguss', 88, 'Relaxed', 116, 0.9],
    ];
    for (const [species, level, nature, ev, mult] of cases) {
      const p = new Pokemon(g, species, { level, nature: nature as never, evs: { spe: ev } });
      const base = getSpecies(9, species)!.baseStats.spe;
      const ours = statFormula(base, level, 31, ev, mult);
      expect(ours, `${species} L${level} ${nature} ${ev}`).toBe(p.stats.spe);
    }
  });

  it('stageMultiplier segue a tabela oficial', () => {
    expect(stageMultiplier(0)).toBe(1);
    expect(stageMultiplier(1)).toBe(1.5);
    expect(stageMultiplier(-1)).toBeCloseTo(2 / 3);
    expect(stageMultiplier(6)).toBe(4);
    expect(() => stageMultiplier(7)).toThrow(RangeError);
  });

  it('rejeita geração 1 e 2 (mecânica diferente, não suportada)', () => {
    expect(() => speedRange(2, { species: 'Pikachu' })).toThrow(/não suportada/);
  });
});

describe('faixas de velocidade com incerteza', () => {
  it('sem EV e natureza conhecidos: faixa inclui os extremos e registra suposições', () => {
    const r = speedRange(9, { species: 'Garchomp' });
    expect(r.min).toBe(statFormula(102, 50, 31, 0, 0.9));
    expect(r.max).toBe(statFormula(102, 50, 31, 252, 1.1));
    expect(r.assumptions.length).toBe(2);
  });

  it('com tudo conhecido: faixa de um único valor e sem suposições', () => {
    const r = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1.1 });
    expect(r.min).toBe(169);
    expect(r.max).toBe(169);
    expect(r.assumptions).toEqual([]);
  });

  it('a faixa contém a velocidade real de qualquer EV e natureza válidos (propriedade)', () => {
    const g = Generations.get(9);
    for (const nature of ['Jolly', 'Timid', 'Serious', 'Brave'] as const) {
      for (const ev of [0, 4, 100, 252]) {
        const real = new Pokemon(g, 'Gengar', { level: 50, nature, evs: { spe: ev } }).stats.spe;
        const r = speedRange(9, { species: 'Gengar' });
        expect(real).toBeGreaterThanOrEqual(r.min);
        expect(real).toBeLessThanOrEqual(r.max);
      }
    }
  });

  it('modificador de item e estágio são aplicados nas faixas', () => {
    const base = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1 });
    const scarf = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1, modifier: 1.5 });
    const boosted = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1, boost: 1 });
    expect(scarf.min).toBeGreaterThan(base.min);
    expect(boosted.min).toBeGreaterThan(base.min);
  });
});

describe('ordem de velocidade', () => {
  const fixed = (spe: number) => ({ min: spe, max: spe, assumptions: [] });
  it('responde com certeza quando as faixas não se sobrepõem', () => {
    expect(moveFirst(fixed(200), fixed(100))).toBe('a');
    expect(moveFirst(fixed(100), fixed(200))).toBe('b');
  });
  it('empate apenas quando ambos têm valor único e iguais', () => {
    expect(moveFirst(fixed(150), fixed(150))).toBe('empate');
  });
  it('indeterminado quando as faixas se sobrepõem', () => {
    expect(moveFirst({ min: 100, max: 180, assumptions: [] }, fixed(150))).toBe('indeterminado');
  });
  it('não assume o resultado mais favorável ao usuário', () => {
    // a pode ser mais rápido, mas também pode não ser: não é 'a'.
    expect(moveFirst({ min: 90, max: 200, assumptions: [] }, { min: 100, max: 150, assumptions: [] })).toBe('indeterminado');
  });
});

describe('item/status desconhecido gera faixa (critério 3)', () => {
  it('possibleModifiers [1, 1.5] (pode ser Choice Scarf) cobre sem e com o item', () => {
    const none = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1, modifier: 1 });
    const scarf = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1, modifier: 1.5 });
    const unknown = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1, possibleModifiers: [1, 1.5] });
    expect(unknown.min).toBe(none.min);
    expect(unknown.max).toBe(scarf.max);
    expect(unknown.assumptions.some((a) => a.includes('item/status desconhecido'))).toBe(true);
  });

  it('modifier conhecido sobrescreve possibleModifiers', () => {
    const r = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1, modifier: 1, possibleModifiers: [1, 1.5] });
    expect(r.min).toBe(r.max);
  });

  it('paralisia como possível modificador reduz o mínimo', () => {
    const normal = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1 });
    const maybePar = speedRange(9, { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1, possibleModifiers: [1, 0.5] });
    expect(maybePar.min).toBeLessThan(normal.min);
    expect(maybePar.max).toBe(normal.max);
  });
});

describe('Speed exata conhecida (ex.: pedido do próprio jogador)', () => {
  it('exactSpeed devolve o valor exato, sem faixa, e registra a suposição', () => {
    const r = speedRange(9, { species: 'Cinccino', level: 83, exactSpeed: 239 });
    expect(r.min).toBe(239);
    expect(r.max).toBe(239);
    expect(r.assumptions.some((a) => a.includes('Speed exata'))).toBe(true);
  });

  it('estágio e modificador ainda se aplicam sobre a Speed exata', () => {
    const r = speedRange(9, { species: 'Cinccino', level: 83, exactSpeed: 200, boost: 1, modifier: 1.5 });
    expect(r.min).toBe(Math.floor(Math.floor(200 * 1.5) * 1.5));
    expect(r.max).toBe(r.min);
  });

  it('Speed exata inválida lança erro', () => {
    expect(() => speedRange(9, { species: 'Cinccino', exactSpeed: 0 })).toThrow(RangeError);
    expect(() => speedRange(9, { species: 'Cinccino', exactSpeed: 1.5 })).toThrow(RangeError);
  });
});
