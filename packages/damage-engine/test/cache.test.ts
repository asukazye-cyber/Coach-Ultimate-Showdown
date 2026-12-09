import { beforeEach, describe, expect, it } from 'vitest';
import { clearDamageCache, damageCacheStats, estimateDamage, estimateDamageCached } from '../src/index';

const a = { species: 'Garchomp', evs: { atk: 252 }, nature: 'Jolly', item: 'Choice Band' };
const d = { species: 'Blissey', evs: { hp: 252, def: 252 }, nature: 'Bold' };

describe('cache de dano', () => {
  beforeEach(() => clearDamageCache());

  it('resultado do cache é idêntico ao cálculo direto', () => {
    expect(estimateDamageCached(9, a, d, 'Outrage')).toEqual(estimateDamage(9, a, d, 'Outrage'));
  });

  it('segunda consulta idêntica é acerto de cache, não recálculo', () => {
    estimateDamageCached(9, a, d, 'Outrage');
    estimateDamageCached(9, a, d, 'Outrage');
    expect(damageCacheStats()).toMatchObject({ hits: 1, misses: 1, size: 1 });
  });

  it('campos diferentes geram chaves diferentes', () => {
    const plain = estimateDamageCached(9, a, d, 'Outrage');
    const crit = estimateDamageCached(9, a, d, 'Outrage', { isCrit: true });
    expect(crit.min).toBeGreaterThan(plain.min);
    expect(damageCacheStats().misses).toBe(2);
  });

  it('o cache não vaza entre entradas de combatentes diferentes', () => {
    const r1 = estimateDamageCached(9, a, d, 'Outrage');
    const r2 = estimateDamageCached(9, { ...a, nature: 'Adamant' }, d, 'Outrage');
    expect(r1.max).not.toBe(r2.max);
  });
});
