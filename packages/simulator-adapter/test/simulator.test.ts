import { describe, expect, it } from 'vitest';
import { parseLog } from '@coach/battle-parser';
import { buildBattleState } from '@coach/battle-state';
import { mulberry32, runSyntheticBattle, type Seed } from '../src/index';

const TEAM_A = `Pikachu @ Light Ball
Ability: Static
Level: 50
EVs: 252 Atk / 4 SpD / 252 Spe
Jolly Nature
- Volt Tackle
- Iron Tail
- Thunderbolt
- Quick Attack

Charizard @ Choice Scarf
Ability: Blaze
Level: 50
EVs: 252 SpA / 4 SpD / 252 Spe
Timid Nature
- Flamethrower
- Air Slash
- Solar Beam
- Roost`;

const TEAM_B = `Gengar @ Life Orb
Ability: Cursed Body
Level: 50
EVs: 252 SpA / 4 SpD / 252 Spe
Timid Nature
- Shadow Ball
- Sludge Bomb
- Focus Blast
- Thunderbolt

Garchomp @ Yache Berry
Ability: Rough Skin
Level: 50
EVs: 252 Atk / 4 SpD / 252 Spe
Jolly Nature
- Earthquake
- Dragon Claw
- Stone Edge
- Swords Dance`;

const stripTimestamps = (log: string) =>
  log.split('\n').filter((l) => !l.startsWith('|t:|')).join('\n');

describe('simulador oficial (@pkmn/sim): partidas sintéticas', () => {
  const seed: Seed = [7, 11, 13, 17];

  it('termina com vencedor válido e sem exceder o limite de turnos', async () => {
    const r = await runSyntheticBattle({ seed, p1Team: TEAM_A, p2Team: TEAM_B, maxTurns: 300 });
    expect(['p1', 'p2', 'tie']).toContain(r.winner);
    expect(r.turns).toBeGreaterThan(0);
    expect(r.turns).toBeLessThanOrEqual(300);
    expect(r.log).toContain('|win|');
  });

  it('é reprodutível: mesma seed produz o mesmo log (exceto timestamps)', async () => {
    const a = await runSyntheticBattle({ seed, p1Team: TEAM_A, p2Team: TEAM_B });
    const b = await runSyntheticBattle({ seed, p1Team: TEAM_A, p2Team: TEAM_B });
    expect(stripTimestamps(a.log)).toBe(stripTimestamps(b.log));
    expect(a.winner).toBe(b.winner);
  });

  it('seeds diferentes geram batalhas diferentes', async () => {
    const a = await runSyntheticBattle({ seed: [1, 2, 3, 4], p1Team: TEAM_A, p2Team: TEAM_B });
    const b = await runSyntheticBattle({ seed: [9, 8, 7, 6], p1Team: TEAM_A, p2Team: TEAM_B });
    expect(stripTimestamps(a.log)).not.toBe(stripTimestamps(b.log));
  });

  it('falha explicitamente quando o limite de turnos é atingido', async () => {
    await expect(
      runSyntheticBattle({ seed, p1Team: TEAM_A, p2Team: TEAM_B, maxTurns: 1 }),
    ).rejects.toThrow(/excedeu 1 turnos/);
  });

  it('rejeita time inválido em vez de simular com dados vazios', async () => {
    await expect(
      runSyntheticBattle({ seed, p1Team: 'isto não é um time', p2Team: TEAM_B }),
    ).rejects.toThrow();
  });

  it('o log gerado é totalmente reconhecido pelo parser (sem linhas desconhecidas)', async () => {
    const r = await runSyntheticBattle({ seed, p1Team: TEAM_A, p2Team: TEAM_B });
    const state = buildBattleState(parseLog(r.log));
    expect(state.unknownLines).toEqual([]);
    expect(state.ended).toBe(true);
    expect(state.sides.p1?.team.length).toBeGreaterThan(0);
    expect(state.sides.p2?.team.length).toBeGreaterThan(0);
  });

  it('gerador PRNG é determinístico', () => {
    const f1 = mulberry32(42);
    const f2 = mulberry32(42);
    expect([f1(), f1(), f1()]).toEqual([f2(), f2(), f2()]);
  });
});
