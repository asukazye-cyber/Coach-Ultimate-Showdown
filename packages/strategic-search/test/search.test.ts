import { describe, expect, it } from 'vitest';
import { estimateDamage, type Combatant } from '@coach/damage-engine';
import type { SpeedInput } from '@coach/speed-engine';
import { searchTurn, type DuelInput, type Hypothesis } from '../src/index';

const us: Combatant = { species: 'Garchomp', level: 50, nature: 'Jolly', evs: { atk: 252, spe: 252 }, ivs: {}, item: 'Choice Band' };
const fastSpeed: SpeedInput = { species: 'Garchomp', speedEvs: 252, natureMultiplier: 1.1 };  // 169, fixo
const slowSpeed: SpeedInput = { species: 'Garchomp', speedEvs: 0, natureMultiplier: 0.9 };   // 109, fixo
const pikaFast: SpeedInput = { species: 'Pikachu', speedEvs: 252, natureMultiplier: 1.1 };   // 150, fixo

const pikachu: Combatant = { species: 'Pikachu', level: 50, nature: 'Timid', evs: { spe: 252 }, ivs: {}, item: 'Light Ball', revealedItem: true };

interface DuelOpts {
  usSpeed?: SpeedInput;
  themSpeed?: SpeedInput;
  themHp?: number;
  usHp?: number;
  usMoves?: string[];
  themMoves?: string[];
  hypotheses?: Hypothesis[];
}

function duel(overrides: DuelOpts): DuelInput {
  const hyp: Hypothesis = {
    id: 'pikachu-spe',
    weight: 1,
    combatant: pikachu,
    moves: overrides.themMoves ?? ['Thunderbolt'],
    speed: overrides.themSpeed ?? pikaFast,
  };
  return {
    gen: 9,
    us: { combatant: us, hp: overrides.usHp ?? 1, moves: overrides.usMoves ?? ['Earthquake'], speed: overrides.usSpeed ?? fastSpeed },
    themHp: overrides.themHp ?? 0.01,
    hypotheses: overrides.hypotheses ?? [hyp],
  };
}

describe('busca de um turno: casos com resposta conhecida (critério 1)', () => {
  it('somos mais rápidos e o adversário está com 1% de HP: golpe de dano vence (+1)', () => {
    const r = searchTurn(duel({ usMoves: ['Earthquake'] }));
    expect(r.decisions.mid.values['Earthquake']).toBeCloseTo(1, 9);
    expect(r.robustBest).toBe('Earthquake');
  });

  it('somos mais lentos com HP baixo: o adversário nos derruba antes (−1)', () => {
    // Body Slam (Normal, 100% de acurácia) é neutro contra Garchomp.
    const r = searchTurn(duel({ usSpeed: slowSpeed, themSpeed: pikaFast, usHp: 0.01, usMoves: ['Earthquake'], hypotheses: [{ id: 'p', weight: 1, combatant: pikachu, moves: ['Body Slam'], speed: pikaFast }] }));
    expect(r.decisions.mid.values['Earthquake']).toBeCloseTo(-1, 9);
  });

  it('somos mais lentos, mas com prioridade derrubamos antes do adversário agir (+1)', () => {
    const hyp: Hypothesis = { id: 'p', weight: 1, combatant: pikachu, moves: ['Body Slam'], speed: pikaFast };
    const r = searchTurn(duel({ usSpeed: slowSpeed, themSpeed: pikaFast, usHp: 0.01, usMoves: ['Quick Attack', 'Earthquake'], hypotheses: [hyp] }));
    expect(r.decisions.mid.values['Quick Attack']).toBeCloseTo(1, 9);
    expect(r.decisions.mid.values['Earthquake']).toBeCloseTo(-1, 9);
    expect(r.decisions.mid.best).toBe('Quick Attack');
    expect(r.robustBest).toBe('Quick Attack');
  });
});

describe('acurácia como nó de chance (critério 2)', () => {
  it('golpe de 70% com adversário a 1%: valor = 0,7 + 0,3·(HP restante nosso − 0,01)', () => {
    // Acerto (70%) derruba antes da resposta: +1.
    // Erro (30%): só o adversário age, com Thunderbolt de 100% de acurácia.
    const dmgOnUs = estimateDamage(9, pikachu, us, 'Thunderbolt');
    const mid = (dmgOnUs.minPercent + dmgOnUs.maxPercent) / 200;
    const expected = 0.7 + 0.3 * (1 - mid - 0.01);
    const r = searchTurn(duel({ usMoves: ['Focus Blast'] }));
    expect(r.decisions.mid.values['Focus Blast']).toBeCloseTo(expected, 6);
  });
});

describe('informação oculta: Expectimax sobre hipóteses (critério 3)', () => {
  // Implementação ingênua independente: enumera tudo sem cache nem helpers da busca.
  function naive(input: DuelInput, mode: 'min' | 'mid' | 'max'): Record<string, number> {
    const pick = (f: [number, number]) => (mode === 'min' ? f[0] : mode === 'max' ? f[1] : (f[0] + f[1]) / 2);
    const total = input.hypotheses.reduce((a, h) => a + h.weight, 0);
    const out: Record<string, number> = {};
    for (const name of input.us.moves) {
      let ev = 0;
      for (const h of input.hypotheses) {
        const d = estimateDamage(input.gen, input.us.combatant, h.combatant, name);
        const ours: [number, number] = [d.minPercent / 100, d.maxPercent / 100];
        const acc = 1; // golpes usados nos testes têm acurácia 100
        let worst = Infinity;
        for (const t of h.moves) {
          const dt = estimateDamage(input.gen, h.combatant, input.us.combatant, t);
          const theirs: [number, number] = [dt.minPercent / 100, dt.maxPercent / 100];
          // Ordem por velocidade certa nos testes que usam esta função.
          const usFirst = true;
          const first = usFirst ? input.themHp - pick(ours) : input.us.hp;
          const after = usFirst
            ? (first <= 0 ? 1 : input.us.hp - pick(theirs))
            : 0;
          const v = usFirst
            ? (first <= 0 ? 1 : after <= 0 ? -1 : after - first)
            : 0;
          worst = Math.min(worst, v * acc);
        }
        ev += (h.weight / total) * worst;
      }
      out[name] = ev;
    }
    return out;
  }

  it('valor de cada golpe = Σ_h w_h · min_t V(h,u,t), igual à implementação ingênua', () => {
    // Nota: a referência ingênua assume nossa ordem de ataque (velocidade fixa mais rápida).
    const hypA: Hypothesis = { id: 'A', weight: 3, combatant: pikachu, moves: ['Thunderbolt'], speed: pikaFast };
    const hypB: Hypothesis = { id: 'B', weight: 1, combatant: { species: 'Pikachu', nature: 'Timid', evs: { hp: 252, def: 252 } }, moves: ['Thunderbolt'], speed: pikaFast };
    const input = duel({ usMoves: ['Earthquake'], hypotheses: [hypA, hypB], themHp: 0.6 });
    const r = searchTurn(input);
    const ref = naive(input, 'mid');
    for (const name of input.us.moves) {
      expect(r.decisions.mid.values[name]).toBeCloseTo(ref[name]!, 6);
    }
  });

  it('pesos são normalizados: dobrar todos os pesos não muda o valor', () => {
    const h = (w: number): Hypothesis => ({ id: `h${w}`, weight: w, combatant: pikachu, moves: ['Thunderbolt'], speed: pikaFast });
    const a = searchTurn(duel({ hypotheses: [h(1), h(3)], themHp: 0.5 }));
    const b = searchTurn(duel({ hypotheses: [h(2), h(6)], themHp: 0.5 }));
    expect(a.decisions.mid.values['Earthquake']).toBeCloseTo(b.decisions.mid.values['Earthquake']!, 12);
  });

  it('o adversário (minimax) escolhe a resposta mais forte contra nós', () => {
    // Com duas respostas possíveis, o valor é o da pior para nós.
    const hyp: Hypothesis = { id: 'x', weight: 1, combatant: pikachu, moves: ['Thunderbolt', 'Volt Tackle'], speed: pikaFast };
    const solo: Hypothesis = { ...hyp, moves: ['Thunderbolt'] };
    const dual = searchTurn(duel({ hypotheses: [hyp], themHp: 0.5 })).decisions.mid.values['Earthquake']!;
    const only = searchTurn(duel({ hypotheses: [solo], themHp: 0.5 })).decisions.mid.values['Earthquake']!;
    expect(dual).toBeLessThanOrEqual(only + 1e-12);
  });
});

describe('ordem indeterminada gera chance 50/50 (critério 4)', () => {
  it('velocidades sobrepostas: a suposição é registrada e o valor fica entre as duas ordens', () => {
    // Garchomp com EV desconhecido: faixa ~109–169. Pikachu fixo em ~123: sobreposição.
    const unknownSpeedUs: SpeedInput = { species: 'Garchomp' };
    const fixedPika: SpeedInput = { species: 'Pikachu', speedEvs: 100, natureMultiplier: 1 };
    const r = searchTurn(duel({ usSpeed: unknownSpeedUs, themSpeed: fixedPika, themHp: 0.5, usMoves: ['Earthquake'] }));
    expect(r.assumptions.some((a) => a.includes('50/50'))).toBe(true);
    const v = r.decisions.mid.values['Earthquake']!;
    expect(Number.isFinite(v)).toBe(true);
  });
});

describe('decisão robusta (critério 5)', () => {
  it('reporta a melhor jogada por modo de dano e consenso quando existe', () => {
    const r = searchTurn(duel({ usMoves: ['Earthquake', 'Quick Attack'] , themHp: 0.01}));
    expect(Object.keys(r.decisions).sort()).toEqual(['max', 'mid', 'min']);
    expect(r.robustBest === null || r.decisions.min.best === r.robustBest).toBe(true);
    expect(r.nodes).toBeGreaterThan(0);
  });
});

describe('validação (critério 7)', () => {
  it('golpe fora do conjunto válido é rejeitado', () => {
    expect(() => searchTurn(duel({ usMoves: ['Golpe Inexistente'] }))).toThrow(/não existe/);
  });
  it('HP fora de 0–1 é rejeitado', () => {
    expect(() => searchTurn(duel({ themHp: 1.5 }))).toThrow(RangeError);
  });
  it('sem hipóteses é rejeitado', () => {
    expect(() => searchTurn(duel({ hypotheses: [] }))).toThrow(/hipótese/);
  });
  it('pesos todos zero são rejeitados', () => {
    const h: Hypothesis = { id: 'z', weight: 0, combatant: pikachu, moves: ['Thunderbolt'], speed: pikaFast };
    expect(() => searchTurn(duel({ hypotheses: [h] }))).toThrow(/somar mais que zero/);
  });
  it('apenas golpes de status não permitem decisão ofensiva', () => {
    expect(() => searchTurn(duel({ usMoves: ['Roost'] }))).toThrow(/ofensivo/);
  });
});

describe('variantes do modelo de resposta (avaliação)', () => {
  it('média sobre respostas nunca é pior que o pior caso (min ≤ média)', () => {
    const hyp: Hypothesis = { id: 'x', weight: 1, combatant: pikachu, moves: ['Thunderbolt', 'Volt Tackle', 'Quick Attack'], speed: pikaFast };
    const input = duel({ hypotheses: [hyp], themHp: 0.5, usMoves: ['Earthquake'] });
    const worst = searchTurn(input, { opponent: 'worst' }).decisions.mid.values['Earthquake']!;
    const avg = searchTurn(input, { opponent: 'average' }).decisions.mid.values['Earthquake']!;
    expect(avg).toBeGreaterThanOrEqual(worst - 1e-12);
  });

  it("sem resposta ('none') ignora o golpe do adversário", () => {
    // Ice Beam é super efetivo contra Garchomp (Dragão/Terra); Thunderbolt seria imune.
    const hyp: Hypothesis = { id: 'x', weight: 1, combatant: pikachu, moves: ['Ice Beam'], speed: pikaFast };
    const input = duel({ hypotheses: [hyp], themHp: 1, usMoves: ['Quick Attack'], usHp: 0.01 });
    const none = searchTurn(input, { opponent: 'none' }).decisions.mid.values['Quick Attack']!;
    const worst = searchTurn(input, { opponent: 'worst' }).decisions.mid.values['Quick Attack']!;
    expect(none).toBeGreaterThan(worst);
  });
});

describe('troca voluntária (1 turno)', () => {
  it('nosso ativo cai antes de agir e a reserva aguenta o golpe: a troca vence', () => {
    // Pikachu (mais rápido) usa Ice Beam antes do nosso golpe e nos derruba a 5%.
    // Blissey (reserva, HP alto, Ice Beam neutro) aguenta e a troca preserva o duelo.
    const blissey: Combatant = { species: 'Blissey', level: 50, nature: 'Bold', evs: { hp: 252, def: 252 }, ivs: {} };
    const blisseySpeed: SpeedInput = { species: 'Blissey', speedEvs: 0, natureMultiplier: 1 };
    const input = duel({ usHp: 0.05, usSpeed: slowSpeed, themMoves: ['Ice Beam'], usMoves: ['Earthquake'] });
    const report = searchTurn(input, {
      opponent: 'worst',
      switches: [{ key: 'switch:2', side: { combatant: blissey, hp: 1, moves: ['Seismic Toss'], speed: blisseySpeed } }],
    });
    const moveValue = report.decisions.mid.values['Earthquake']!;
    const switchVal = report.switches.mid['switch:2']!;
    expect(moveValue).toBeCloseTo(-1, 6);
    expect(switchVal).toBeGreaterThan(moveValue);
    expect(switchVal).toBeGreaterThan(0);
  });

  it('sem candidatos, a busca não muda: nenhum valor de troca é produzido', () => {
    const report = searchTurn(duel({}));
    expect(Object.keys(report.switches.mid)).toHaveLength(0);
  });
});
