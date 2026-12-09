import { describe, expect, it } from 'vitest';
import {
  parseDetails,
  parseHpStatus,
  parseLine,
  parseLog,
  parsePokemonRef,
} from '../src/index';

describe('parser: campos básicos', () => {
  it('identifica lado, posição e nome de Pokémon', () => {
    expect(parsePokemonRef('p1a: Pikachu')).toMatchObject({ side: 'p1', position: 'a', name: 'Pikachu' });
    expect(parsePokemonRef('p2: Charizard')).toMatchObject({ side: 'p2', name: 'Charizard' });
    expect(parsePokemonRef('lixo')).toBeUndefined();
  });

  it('interpreta DETAILS com nível, gênero e shiny', () => {
    expect(parseDetails('Pikachu, L50, M')).toMatchObject({ species: 'Pikachu', level: 50, gender: 'M' });
    expect(parseDetails('Gyarados, L100, F, shiny')).toMatchObject({ level: 100, gender: 'F', shiny: true });
  });

  it('interpreta HP em fração, porcentagem, status e desmaio', () => {
    expect(parseHpStatus('48/100 par')).toMatchObject({ current: 48, max: 100, status: 'par', fainted: false });
    expect(parseHpStatus('0 fnt')).toMatchObject({ current: 0, fainted: true });
    expect(parseHpStatus('73/100')).toMatchObject({ current: 73, max: 100, fainted: false });
  });
});

describe('parser: linhas de protocolo', () => {
  it('converte switch e move em eventos tipados', () => {
    expect(parseLine('|switch|p1a: Pikachu|Pikachu, L50, M|110/110')).toMatchObject({
      type: 'switch',
      pokemon: { side: 'p1', name: 'Pikachu' },
      details: { species: 'Pikachu' },
      hp: { current: 110, max: 110 },
      drag: false,
    });
    expect(parseLine('|move|p2a: Pikachu|Quick Attack|p1a: Pikachu')).toMatchObject({
      type: 'move',
      move: 'Quick Attack',
      target: { side: 'p1', name: 'Pikachu' },
    });
  });

  it('converte dano, faint, turno e vitória', () => {
    expect(parseLine('|-damage|p1a: Pikachu|55/110')).toMatchObject({ type: 'damage', hp: { current: 55 } });
    expect(parseLine('|faint|p2a: Pikachu')).toMatchObject({ type: 'faint' });
    expect(parseLine('|turn|2')).toEqual({ type: 'turn', turn: 2 });
    expect(parseLine('|win|Alice')).toEqual({ type: 'win', winner: 'Alice' });
  });

  it('converte informações de equipe (poke) sem revelar set', () => {
    const e = parseLine('|poke|p2|Charizard, L50, M|');
    expect(e).toMatchObject({ type: 'poke', side: 'p2', details: { species: 'Charizard' }, item: false });
  });

  it('separa mensagens válidas sem modelagem (info) de desconhecidas (unknown)', () => {
    expect(parseLine('|-crit|p2a: Pikachu')).toMatchObject({ type: 'info', kind: '-crit' });
    expect(parseLine('|upkeep|')).toMatchObject({ type: 'info', kind: 'upkeep' });
    expect(parseLine('|-mensagem-inventada|x')).toMatchObject({ type: 'unknown' });
    expect(parseLine('linha sem barra')).toMatchObject({ type: 'unknown', raw: 'linha sem barra' });
  });

  it('ignora linhas de timestamp e vazias em parseLog', () => {
    const events = parseLog('|t:|123\n|turn|1\n\n|turn|2\n');
    expect(events.map((e) => e.type)).toEqual(['turn', 'turn']);
  });
});
