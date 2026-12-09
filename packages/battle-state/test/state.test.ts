import { describe, expect, it } from 'vitest';
import { parseLog } from '@coach/battle-parser';
import { buildBattleState, cloneBattleState, createBattleState, applyEvent } from '../src/index';
import { parseLine } from '@coach/battle-parser';

const LOG = `|gen|9
|player|p1|Alice
|player|p2|Bob
|poke|p1|Pikachu, L50, M|
|poke|p2|Charizard, L50, M|
|start
|switch|p1a: Pikachu|Pikachu, L50, M|110/110
|switch|p2a: Charizard|Charizard, L50, M|153/153
|turn|1
|move|p1a: Pikachu|Volt Tackle|p2a: Charizard
|-damage|p2a: Charizard|60/153
|-item|p2a: Charizard|Choice Scarf
|faint|p1a: Pikachu
|win|Bob`;

describe('estado de batalha: proveniência', () => {
  const state = buildBattleState(parseLog(LOG));

  it('registra informações observadas como reveladas', () => {
    expect(state.gen).toEqual({ value: 9, provenance: 'revealed' });
    expect(state.sides.p1?.name.value).toBe('Alice');
    expect(state.turn).toBe(1);
    expect(state.ended).toBe(true);
    expect(state.winner.value).toBe('Bob');
  });

  it('marca como desconhecido o que nunca foi observado (item do Pokémon de Alice)', () => {
    const pikachu = state.sides.p1?.team.find((p) => p.species.value === 'Pikachu');
    expect(pikachu?.item).toEqual({ value: null, provenance: 'unknown' });
    expect(pikachu?.ability.provenance).toBe('unknown');
  });

  it('só revela item após observação direta', () => {
    const charizard = state.sides.p2?.team.find((p) => p.species.value === 'Charizard');
    expect(charizard?.item).toEqual({ value: 'Choice Scarf', provenance: 'revealed' });
  });

  it('registra golpes apenas quando usados', () => {
    const pikachu = state.sides.p1?.team.find((p) => p.species.value === 'Pikachu');
    expect(pikachu?.moves).toEqual([{ name: 'Volt Tackle', provenance: 'revealed' }]);
    const charizard = state.sides.p2?.team.find((p) => p.species.value === 'Charizard');
    expect(charizard?.moves).toEqual([]);
  });

  it('atualiza HP e desmaio', () => {
    const pikachu = state.sides.p1?.team.find((p) => p.species.value === 'Pikachu');
    expect(pikachu?.fainted).toBe(true);
    expect(pikachu?.hp.value).toEqual({ current: 0, max: 110 });
    const charizard = state.sides.p2?.team.find((p) => p.species.value === 'Charizard');
    expect(charizard?.hp.value).toEqual({ current: 60, max: 153 });
  });

  it('preenche preview de time com espécie revelada e marca a origem', () => {
    const s = state.sides.p2?.team.find((p) => p.species.value === 'Charizard');
    expect(s?.inTeamPreview).toBe(true);
  });
});

describe('estado de batalha: segurança e isolamento', () => {
  it('clone não compartilha mutações com o original', () => {
    const base = buildBattleState(parseLog(LOG));
    const copy = cloneBattleState(base);
    applyEvent(copy, parseLine('|turn|9'));
    expect(base.turn).toBe(1);
    expect(copy.turn).toBe(9);
  });

  it('linhas desconhecidas são preservadas, não descartadas', () => {
    const state = createBattleState();
    applyEvent(state, parseLine('|-mensagem-nova|x'));
    expect(state.unknownLines).toEqual(['|-mensagem-nova|x']);
  });
});
