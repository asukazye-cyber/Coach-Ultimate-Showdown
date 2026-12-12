/**
 * Batalha REAL gravada no servidor Pokémon Showdown oficial (pacote
 * pokemon-showdown@0.11.11, rodando localmente, sem ladder). Os dois times
 * são aleatórios e as decisões foram feitas por clientes de teste no
 * servidor local. Veja fixtures/live-local/README.md.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseLog, parseLine } from '@coach/battle-parser';
import { buildBattleState } from '../src/index';

const LOG = readFileSync(
  resolve(__dirname, '../../../fixtures/live-local/battle-gen9randombattle-2.log'),
  'utf8',
);

describe('log real do servidor Showdown oficial (local)', () => {
  const events = parseLog(LOG);
  const state = buildBattleState(events);

  it('nenhuma linha fica desconhecida', () => {
    expect(events.filter((e) => e.type === 'unknown')).toEqual([]);
    expect(state.unknownLines).toEqual([]);
  });

  it('a batalha termina com vencedor revelado e turnos coerentes com o log', () => {
    const lastTurn = Math.max(...events.flatMap((e) => (e.type === 'turn' ? [e.turn] : [])));
    expect(state.ended).toBe(true);
    // Valores da gravação atual (tools/live-local/record-battle.mjs): BotB vence em 19 turnos.
    expect(state.winner).toEqual({ value: 'BotB', provenance: 'revealed' });
    expect(state.turn).toBe(lastTurn);
    expect(lastTurn).toBe(19);
  });

  it('cada lado tem Pokémon observados e o time é o mesmo que apareceu no log', () => {
    expect(state.sides.p1?.team.length).toBeGreaterThan(0);
    expect(state.sides.p2?.team.length).toBeGreaterThan(0);
    expect(state.sides.p1?.name.value).toBe('BotA');
    expect(state.sides.p2?.name.value).toBe('BotB');
  });

  it('o log contém um único cabeçalho de sala (não duplicado)', () => {
    expect(events.filter((e) => e.type === 'gen')).toHaveLength(1);
  });
});

describe('linhas de ciclo de vida e mudança de forma', () => {
  it('init/title/deinit são informativas, não desconhecidas', () => {
    expect(parseLine('|init|battle')).toMatchObject({ type: 'info', kind: 'init' });
    expect(parseLine('|title|BotA vs. BotB')).toMatchObject({ type: 'info', kind: 'title' });
    expect(parseLine('|deinit')).toMatchObject({ type: 'info', kind: 'deinit' });
  });

  it('detailschange atualiza a espécie observada do Pokémon', () => {
    const state = buildBattleState(
      parseLog('|switch|p1a: Mimikyu|Mimikyu, L79, F|100/100\n|detailschange|p1a: Mimikyu|Mimikyu-Busted, L79, F'),
    );
    const mimi = state.sides.p1?.team.find((p) => p.nickname === 'Mimikyu');
    expect(mimi?.species).toEqual({ value: 'Mimikyu-Busted', provenance: 'revealed' });
  });
});

describe('mensagens modeladas no estado', () => {
  it('sethp atualiza o HP sem apagar o máximo conhecido', () => {
    const state = buildBattleState(
      parseLog('|switch|p1a: X|Pikachu, L50, M|100/100\n|-sethp|p1a: X|40'),
    );
    expect(state.sides.p1?.team[0]?.hp.value).toEqual({ current: 40, max: 100 });
  });

  it('setboost define o valor e clearallboost zera todos', () => {
    const state = buildBattleState(
      parseLog('|switch|p1a: X|Pikachu, L50, M|100/100\n|-setboost|p1a: X|atk|2\n|-clearallboost'),
    );
    expect(state.sides.p1?.team[0]?.boosts).toEqual({});
  });

  it('cureteam limpa o status de todo o lado', () => {
    const state = buildBattleState(
      parseLog('|switch|p1a: X|Pikachu, L50, M|100/100\n|-status|p1a: X|par\n|-cureteam|p1a: X'),
    );
    expect(state.sides.p1?.team[0]?.status.value).toBe('');
  });

  it('formechange muda a espécie observada', () => {
    const state = buildBattleState(
      parseLog('|switch|p1a: X|Mimikyu, L79, F|100/100\n|-formechange|p1a: X|Mimikyu-Busted|100/100'),
    );
    expect(state.sides.p1?.team[0]?.species.value).toBe('Mimikyu-Busted');
  });
});
