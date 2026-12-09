/**
 * Cache de cálculo de dano. A mesma consulta (mesmos combatentes, golpe e campo)
 * devolve o resultado guardado. Estrutura plana: chave por JSON estável.
 */
import { estimateDamage, type Combatant, type DamageResult, type Field } from './index';
import type { Gen } from '@coach/data';

const cache = new Map<string, DamageResult>();
let hits = 0;
let misses = 0;

function stableKey(gen: Gen, a: Combatant, d: Combatant, move: string, field: Field): string {
  return JSON.stringify([gen, a, d, move, field, Object.keys(field).sort()]);
}

export function estimateDamageCached(
  gen: Gen,
  attacker: Combatant,
  defender: Combatant,
  move: string,
  field: Field = {},
): DamageResult {
  const key = stableKey(gen, attacker, defender, move, field);
  const found = cache.get(key);
  if (found) {
    hits++;
    return found;
  }
  misses++;
  const result = estimateDamage(gen, attacker, defender, move, field);
  cache.set(key, result);
  return result;
}

export function damageCacheStats(): { hits: number; misses: number; size: number } {
  return { hits, misses, size: cache.size };
}

export function clearDamageCache(): void {
  cache.clear();
  hits = 0;
  misses = 0;
}
