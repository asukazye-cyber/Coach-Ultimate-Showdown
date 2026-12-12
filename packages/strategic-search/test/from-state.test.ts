import { describe, expect, it } from 'vitest';
import { parseLog } from '@coach/battle-parser';
import { buildBattleState } from '@coach/battle-state';
import { duelFromState, searchTurn, StateNotReadyError } from '../src/index';

// Log de protocolo mínimo e escrito à mão (não depende de arquivos ignorados pelo Git).
const LOG = [
  '|gen|9',
  '|player|p1|Ash|1|',
  '|player|p2|Gary|2|',
  '|poke|p1|Garchomp, L50, M|',
  '|poke|p2|Pikachu, L50, M|',
  '|start',
  '|switch|p1a: Garchomp|Garchomp, L50, M|310/310',
  '|switch|p2a: Pikachu|Pikachu, L50, M|200/200',
  '|move|p2a: Pikachu|Thunderbolt|p1a: Garchomp',
  '|-damage|p1a: Garchomp|250/310',
  '|turn|2',
].join('\n');

function stateFrom(log: string) {
  return buildBattleState(parseLog(log));
}

describe('ponte estado observado → busca de um turno', () => {
  it('monta o DuelInput a partir do estado observado (HP, geração, golpes observados)', () => {
    const { input, assumptions } = duelFromState(stateFrom(LOG), { us: 'p1', ourMoves: ['Earthquake', 'Outrage'] });
    expect(input.gen).toBe(9);
    expect(input.us.hp).toBeCloseTo(250 / 310, 9);
    expect(input.themHp).toBe(1);
    expect(input.us.moves).toEqual(['Earthquake', 'Outrage']);
    expect(input.hypotheses[0]!.moves).toEqual(['Thunderbolt']);
    expect(assumptions.some((a) => a.includes('limitados aos observados'))).toBe(true);
  });

  it('não atribui item ao adversário quando o item não foi revelado', () => {
    const { input } = duelFromState(stateFrom(LOG), { us: 'p1', ourMoves: ['Earthquake'] });
    expect(input.hypotheses[0]!.combatant.item).toBeUndefined();
    expect(input.hypotheses[0]!.combatant.revealedItem).toBeUndefined();
  });

  it('registra EV de Speed nosso como desconhecido quando não informado', () => {
    const { assumptions } = duelFromState(stateFrom(LOG), { us: 'p1', ourMoves: ['Earthquake'] });
    expect(assumptions.some((a) => a.includes('faixa 0–252'))).toBe(true);
  });

  it('o pipeline completo roda e devolve decisões nos três modos', () => {
    const { input } = duelFromState(stateFrom(LOG), { us: 'p1', ourMoves: ['Earthquake', 'Outrage'] });
    const r = searchTurn(input);
    expect(Object.keys(r.decisions).sort()).toEqual(['max', 'mid', 'min']);
    expect(['Earthquake', 'Outrage']).toContain(r.decisions.mid.best);
  });

  it('sem Pokémon ativo no estado: erro explícito, não valor inventado', () => {
    const empty = buildBattleState(parseLog('|gen|9\n|start'));
    expect(() => duelFromState(empty, { us: 'p1', ourMoves: ['Earthquake'] })).toThrow(StateNotReadyError);
  });

  it('exige ao menos um golpe nosso', () => {
    expect(() => duelFromState(stateFrom(LOG), { us: 'p1', ourMoves: [] })).toThrow(/golpe nosso/);
  });
});
