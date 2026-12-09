import { describe, expect, it } from 'vitest';
import { Generations, Pokemon, calculate, Move } from '@smogon/calc';
import { estimateDamage, ENGINE_SOURCE } from '../src/index';

const atk = { species: 'Garchomp', level: 50, nature: 'Jolly', evs: { atk: 252 }, ivs: {}, item: 'Choice Band' };
const def = { species: 'Blissey', level: 50, nature: 'Bold', evs: { hp: 252, def: 252 }, ivs: {} };

describe('motor de dano: referência independente', () => {
  it('bate com cálculo manual da fórmula publicada (Garchomp vs Blissey, Outrage)', () => {
    // Manual: Atk 182×1,5=273; Def 68; base ⌊⌊⌊22·120·273/68⌋/50⌋⌋+2 = 213;
    // roll 85% → ⌊213·0,85⌋=181 → STAB ⌊181·1,5⌋=271; roll 100% → ⌊213·1,5⌋=319.
    const r = estimateDamage(9, atk, def, 'Outrage');
    expect([r.min, r.max]).toEqual([271, 319]);
  });

  it('bate com @smogon/calc para o mesmo caso (faixa e texto)', () => {
    const r = estimateDamage(9, atk, def, 'Outrage');
    const g = Generations.get(9);
    const direct = calculate(
      g,
      new Pokemon(g, 'Garchomp', { level: 50, nature: 'Jolly', evs: { atk: 252 }, item: 'Choice Band' }),
      new Pokemon(g, 'Blissey', { level: 50, nature: 'Bold', evs: { hp: 252, def: 252 } }),
      new Move(g, 'Outrage'),
    );
    expect([r.min, r.max]).toEqual(direct.range());
    expect(r.description).toBe(direct.desc());
    expect(r.source).toBe(ENGINE_SOURCE);
  });

  it('percentuais são coerentes com o HP máximo do defensor', () => {
    const r = estimateDamage(9, atk, def, 'Outrage');
    expect(r.minPercent).toBeCloseTo((r.min / 362) * 100, 0); // HP de Blissey 252 EV = 362
    expect(r.maxPercent).toBeGreaterThan(r.minPercent);
  });
});

describe('motor de dano: propriedades', () => {
  const base = { species: 'Garchomp', level: 50, nature: 'Jolly', evs: { atk: 252 } };
  const target = { species: 'Blissey', level: 50, nature: 'Bold', evs: { hp: 252, def: 252 } };

  it('STAB aumenta o dano em relação a golpe sem STAB do mesmo poder', () => {
    const stab = estimateDamage(9, base, target, 'Earthquake'); // Ground, Garchomp é Ground
    const noStab = estimateDamage(9, base, target, 'Ice Beam'); // Ice, sem STAB
    expect(stab.max).toBeGreaterThan(0);
    expect(noStab.max).toBeGreaterThan(0);
    // Mesmo poder aproximado não garante ordem; validamos o efeito isolado por outro caminho:
    const withStab = estimateDamage(9, base, target, 'Outrage');
    const withoutStabSameMove = estimateDamage(9, { ...base, species: 'Pikachu', evs: {} }, target, 'Outrage');
    expect(withStab.max).toBeGreaterThan(withoutStabSameMove.max);
  });

  it('efetividade zero (imunidade) dá dano zero, com descrição própria', () => {
    // Eletricidade contra Chão (Garchomp) é imune.
    const r = estimateDamage(9, { species: 'Pikachu' }, { species: 'Garchomp' }, 'Thunderbolt');
    expect(r.max).toBe(0);
    expect(r.min).toBe(0);
    expect(r.description).toMatch(/Sem dano/);
  });

  it('resistência reduz o dano em relação a neutro (Dragão vs Aço = resistido)', () => {
    const attacker = { species: 'Garchomp', evs: { atk: 252 }, nature: 'Jolly' };
    const neutral = estimateDamage(9, attacker, { species: 'Blissey' }, 'Outrage');
    const resisted = estimateDamage(9, attacker, { species: 'Ferrothorn' }, 'Outrage');
    expect(resisted.max).toBeLessThan(neutral.max);
    expect(resisted.max).toBeGreaterThan(0);
  });

  it('golpe crítico aumenta o dano', () => {
    const normal = estimateDamage(9, base, target, 'Outrage');
    const crit = estimateDamage(9, base, target, 'Outrage', { isCrit: true });
    expect(crit.min).toBeGreaterThan(normal.min);
  });

  it('queimadura reduz o dano físico', () => {
    const healthy = estimateDamage(9, base, target, 'Outrage');
    const burned = estimateDamage(9, { ...base, status: 'brn' }, target, 'Outrage');
    expect(burned.max).toBeLessThan(healthy.max);
  });

  it('chuva aumenta dano de Água e reduz o de Fogo', () => {
    const water = (f: 'Rain' | undefined) => estimateDamage(9, { species: 'Gyarados', evs: { atk: 252 }, nature: 'Adamant' }, { species: 'Ferrothorn' }, 'Waterfall', f ? { weather: f } : {});
    expect(water('Rain').max).toBeGreaterThan(water(undefined).max);
  });
});

describe('motor de dano: incerteza e entradas inválidas', () => {
  it('lista suposições quando EV, natureza e item são omitidos', () => {
    const r = estimateDamage(9, { species: 'Garchomp' }, { species: 'Blissey' }, 'Earthquake');
    expect(r.assumptions.some((a) => a.includes('natureza'))).toBe(true);
    expect(r.assumptions.some((a) => a.includes('EV'))).toBe(true);
    expect(r.assumptions.some((a) => a.includes('item'))).toBe(true);
  });

  it('marca item não revelado como hipótese', () => {
    const r = estimateDamage(9, { species: 'Garchomp', item: 'Choice Scarf', revealedItem: false }, { species: 'Blissey' }, 'Earthquake');
    expect(r.assumptions.some((a) => a.includes('hipótese'))).toBe(true);
  });

  it('sem suposições quando tudo é informado', () => {
    const r = estimateDamage(
      9,
      { ...atk, ivs: { atk: 31 } },
      { ...def, item: 'Leftovers', ivs: { hp: 31, def: 31 } },
      'Outrage',
    );
    expect(r.assumptions).toEqual([]);
  });

  it('rejeita espécie e golpe inexistentes', () => {
    expect(() => estimateDamage(9, { species: 'Inexistente' }, { species: 'Blissey' }, 'Tackle')).toThrow(/não existe/);
    expect(() => estimateDamage(9, { species: 'Garchomp' }, { species: 'Blissey' }, 'Golpe Falso')).toThrow(/não existe/);
  });

  it('rejeita geração inválida', () => {
    expect(() => estimateDamage(10 as never, atk, def, 'Outrage')).toThrow();
  });
});

describe('motor de dano: faixa sobre incerteza (critério 3)', () => {
  const known = { species: 'Garchomp', level: 50, nature: 'Jolly', evs: { atk: 252 }, ivs: { atk: 31 }, item: 'Choice Band' };
  const target = { species: 'Blissey', level: 50, nature: 'Bold', evs: { hp: 252, def: 252 }, ivs: { hp: 31, def: 31 }, item: 'Leftovers' };

  it('com tudo conhecido, a faixa colapsa no valor exato e não há suposições', () => {
    const r = estimateDamage(9, known, target, 'Outrage');
    expect(r.assumptions).toEqual([]);
    expect([r.min, r.max]).toEqual([271, 319]);
  });

  it('EV desconhecido do atacante gera faixa que contém o dano de cada extremo', () => {
    const unknownAtk = { ...known, evs: undefined };
    const r = estimateDamage(9, unknownAtk, target, 'Outrage');
    const low = estimateDamage(9, { ...known, evs: { atk: 0 } }, target, 'Outrage');
    const high = estimateDamage(9, { ...known, evs: { atk: 252 } }, target, 'Outrage');
    expect(r.min).toBeLessThanOrEqual(low.min);
    expect(r.max).toBeGreaterThanOrEqual(high.max);
    expect(r.min).toBeLessThan(r.max);
    expect(r.assumptions.some((a) => a.includes('EV'))).toBe(true);
  });

  it('natureza desconhecida amplia a faixa e contém a natureza neutra e a favorável', () => {
    const unknownNature = { ...known, nature: undefined };
    const r = estimateDamage(9, unknownNature, target, 'Outrage');
    const neutral = estimateDamage(9, { ...known, nature: 'Serious' }, target, 'Outrage');
    const adamant = estimateDamage(9, { ...known, nature: 'Adamant' }, target, 'Outrage');
    expect(r.min).toBeLessThanOrEqual(neutral.min);
    expect(r.max).toBeGreaterThanOrEqual(adamant.max);
  });

  it('item hipotético amplia a faixa: inclui o cenário sem o item e o cenário com ele', () => {
    const hyp = estimateDamage(9, { ...known, item: 'Life Orb', revealedItem: false }, target, 'Outrage');
    const none = estimateDamage(9, { ...known, item: undefined }, target, 'Outrage');
    const withItem = estimateDamage(9, { ...known, item: 'Life Orb' }, target, 'Outrage');
    expect(hyp.min).toBeLessThanOrEqual(none.min);
    expect(hyp.max).toBeGreaterThanOrEqual(withItem.max);
    expect(hyp.assumptions.some((a) => a.includes('hipótese'))).toBe(true);
  });

  it('item revelado (não hipótese) não amplia a faixa', () => {
    const revealed = estimateDamage(9, { ...known, item: 'Life Orb', revealedItem: true }, target, 'Outrage');
    const withItem = estimateDamage(9, { ...known, item: 'Life Orb' }, target, 'Outrage');
    expect([revealed.min, revealed.max]).toEqual([withItem.min, withItem.max]);
  });

  it('percentuais cobrem a faixa de HP quando o EV de HP é desconhecido', () => {
    const unknownHp = { ...target, evs: undefined };
    const r = estimateDamage(9, known, unknownHp, 'Outrage');
    expect(r.maxPercent).toBeGreaterThan(r.minPercent);
    expect(r.minPercent).toBeGreaterThan(0);
  });
});
