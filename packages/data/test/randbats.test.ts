import { describe, expect, it } from 'vitest';
import { randbatsPrior } from '../src/index';

describe('prior de conjuntos da Random Battle gen 9', () => {
  it('espécie com dados devolve papéis com pool de golpes', () => {
    const g = randbatsPrior('Garchomp');
    expect(g).toBeDefined();
    expect(g!.roles.length).toBeGreaterThan(0);
    expect(g!.roles[0]!.moves.length).toBeGreaterThan(0);
  });

  it('forma cosmética usa a espécie base', () => {
    expect(randbatsPrior('Sawsbuck-Summer')).toEqual(randbatsPrior('Sawsbuck'));
  });

  it('espécie sem dados ou inexistente devolve undefined, sem inventar', () => {
    expect(randbatsPrior('Zzzmon')).toBeUndefined();
  });
});
