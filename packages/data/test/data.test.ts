import { describe, expect, it } from 'vitest';
import { getMove, getSpecies } from '../src/index';

describe('data (@pkmn/dex por geração)', () => {
  it('retorna tipos e base stats de Pikachu na Geração 9', () => {
    const p = getSpecies(9, 'Pikachu');
    expect(p?.types).toEqual(['Electric']);
    expect(p?.baseStats.spe).toBe(90);
    expect(p?.abilities).toContain('Static');
  });

  it('respeita a geração: Umbreon (tipo Dark) não existe na Geração 1', () => {
    expect(getSpecies(1, 'Umbreon')).toBeUndefined();
    expect(getSpecies(2, 'Umbreon')?.types).toEqual(['Dark']);
  });

  it('expõe status não padrão em vez de tratá-lo como válido', () => {
    expect(getSpecies(2, 'Umbreon')?.introducedGen).toBe(2);
    expect(getSpecies(2, 'Umbreon')?.nonstandard).toBeNull();
  });

  it('retorna dados de golpe com potência e precisão', () => {
    const m = getMove(9, 'Volt Tackle');
    expect(m?.basePower).toBe(120);
    expect(m?.category).toBe('Physical');
    expect(m?.type).toBe('Electric');
  });

  it('rejeita geração inválida em vez de assumir uma', () => {
    expect(() => getSpecies(10, 'Pikachu')).toThrow(RangeError);
    expect(() => getMove(0, 'Tackle')).toThrow(RangeError);
  });

  it('retorna undefined para espécie inexistente', () => {
    expect(getSpecies(9, 'NaoExiste')).toBeUndefined();
  });
});
