import { describe, expect, it } from 'vitest';
import { calcSpeciesName } from '@coach/data';
import { estimateDamage } from '../src/index';

describe('formas de espécie no motor de dano', () => {
  it('forma cosmética (Sawsbuck-Summer) usa a espécie base, que tem as mesmas estatísticas', () => {
    expect(calcSpeciesName(9, 'Sawsbuck-Summer')).toBe('Sawsbuck');
    const cosmetic = estimateDamage(9, { species: 'Sawsbuck-Summer', level: 88 }, { species: 'Blissey' }, 'Return');
    const base = estimateDamage(9, { species: 'Sawsbuck', level: 88 }, { species: 'Blissey' }, 'Return');
    expect(cosmetic.minPercent).toBe(base.minPercent);
    expect(cosmetic.maxPercent).toBe(base.maxPercent);
  });

  it('forma real com stats próprios (Deoxys-Attack) NÃO é trocada pela base', () => {
    expect(calcSpeciesName(9, 'Deoxys-Attack')).toBe('Deoxys-Attack');
    const attack = estimateDamage(9, { species: 'Deoxys-Attack', level: 74 }, { species: 'Blissey' }, 'Psycho Cut');
    const normal = estimateDamage(9, { species: 'Deoxys', level: 74 }, { species: 'Blissey' }, 'Psycho Cut');
    expect(attack.maxPercent).not.toBe(normal.maxPercent);
  });

  it('espécie inexistente continua falhando com erro (não é mascarada)', () => {
    expect(() => estimateDamage(9, { species: 'Zzzmon' }, { species: 'Blissey' }, 'Tackle')).toThrow();
  });
});

describe('formas sem entrada própria no calc', () => {
  it('Deoxys-Normal (stats, tipos e habilidades da base) usa a base, e o calc a aceita', () => {
    expect(calcSpeciesName(9, 'Deoxys-Normal')).toBe('Deoxys');
    expect(() => estimateDamage(9, { species: 'Deoxys-Normal', level: 50 }, { species: 'Blissey' }, 'Psycho Cut')).not.toThrow();
  });
  it('Arceus-Fire (stats iguais, tipo diferente) NÃO é trocada pela base', () => {
    expect(calcSpeciesName(9, 'Arceus-Fire')).toBe('Arceus-Fire');
  });
});
