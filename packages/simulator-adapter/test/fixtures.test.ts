/**
 * Fixtures sintéticas versionadas em fixtures/synthetic/.
 *
 * - Modo verificação (padrão): reexecuta cada batalha com a seed registrada e
 *   exige log idêntico ao gravado (ignorando timestamps). Falha se o simulador
 *   ou o adaptador mudarem o comportamento sem atualizar as fixtures.
 * - Modo geração: `GENERATE_FIXTURES=1 npx vitest run packages/simulator-adapter`
 *   regrava as fixtures. Faça isso apenas de forma deliberada e revise o diff.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseLog } from '@coach/battle-parser';
import { buildBattleState } from '@coach/battle-state';
import { runSyntheticBattle, type Seed } from '../src/index';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '../../..');
const FIXTURES = join(ROOT, 'fixtures/synthetic');
const simVersion: string = (
  JSON.parse(readFileSync(join(ROOT, 'node_modules/@pkmn/sim/package.json'), 'utf8')) as { version: string }
).version;

interface Scenario {
  name: string;
  seed: Seed;
  p1Team: string;
  p2Team: string;
}

const SCENARIOS: Omit<Scenario, 'p1Team' | 'p2Team'>[] = [
  { name: 'pikachu-charizard-vs-gengar-garchomp-s1', seed: [7, 11, 13, 17] },
  { name: 'pikachu-charizard-vs-gengar-garchomp-s2', seed: [1, 2, 3, 4] },
  { name: 'pikachu-charizard-vs-gengar-garchomp-s3', seed: [9, 8, 7, 6] },
];

interface Meta {
  name: string;
  synthetic: true;
  simulator: string;
  formatid: string;
  seed: Seed;
  teams: { p1: string; p2: string };
  winner: string;
  turns: number;
  decisions: number;
}

const stripTs = (log: string) => log.split('\n').filter((l) => !l.startsWith('|t:|')).join('\n');
const teamA = readFileSync(join(FIXTURES, 'teams/team-a.txt'), 'utf8');
const teamB = readFileSync(join(FIXTURES, 'teams/team-b.txt'), 'utf8');

describe('fixtures sintéticas: reprodutibilidade', () => {
  if (process.env.GENERATE_FIXTURES === '1') {
    it('regera fixtures (ação deliberada)', async () => {
      mkdirSync(join(FIXTURES, 'battles'), { recursive: true });
      for (const s of SCENARIOS) {
        const r = await runSyntheticBattle({ seed: s.seed, p1Team: teamA, p2Team: teamB });
        const meta: Meta = {
          name: s.name,
          synthetic: true,
          simulator: simVersion,
          formatid: 'gen9customgame',
          seed: s.seed,
          teams: { p1: 'teams/team-a.txt', p2: 'teams/team-b.txt' },
          winner: r.winner,
          turns: r.turns,
          decisions: r.decisions,
        };
        writeFileSync(join(FIXTURES, 'battles', `${s.name}.log`), stripTs(r.log) + '\n');
        writeFileSync(join(FIXTURES, 'battles', `${s.name}.json`), JSON.stringify(meta, null, 2) + '\n');
      }
    }, 120000);
    return;
  }

  const metaFiles = existsSync(join(FIXTURES, 'battles'))
    ? readdirSync(join(FIXTURES, 'battles')).filter((f) => f.endsWith('.json'))
    : [];

  it('há fixtures versionadas', () => {
    expect(metaFiles.length).toBe(SCENARIOS.length);
  });

  for (const file of metaFiles) {
    it(`reproduz ${file} com a mesma seed`, async () => {
      const meta = JSON.parse(readFileSync(join(FIXTURES, 'battles', file), 'utf8')) as Meta;
      const stored = readFileSync(join(FIXTURES, 'battles', meta.name + '.log'), 'utf8');
      expect(meta.synthetic).toBe(true);
      const r = await runSyntheticBattle({ seed: meta.seed, p1Team: teamA, p2Team: teamB });
      expect(stripTs(r.log).trimEnd()).toBe(stored.trimEnd());
      expect(r.winner).toBe(meta.winner);
      expect(r.turns).toBe(meta.turns);
    }, 60000);

    it(`estado final de ${file} é consistente com os metadados`, () => {
      const meta = JSON.parse(readFileSync(join(FIXTURES, 'battles', file), 'utf8')) as Meta;
      const stored = readFileSync(join(FIXTURES, 'battles', meta.name + '.log'), 'utf8');
      const state = buildBattleState(parseLog(stored));
      expect(state.ended).toBe(true);
      expect(state.unknownLines).toEqual([]);
      expect(state.turn).toBe(meta.turns);
      expect(state.winner.provenance).toBe('revealed');
    });
  }
});
