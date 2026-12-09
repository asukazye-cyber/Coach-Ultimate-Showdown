/**
 * Cobertura contra a lista OFICIAL de mensagens do protocolo do simulador
 * (sim/SIM-PROTOCOL.md, pacote pokemon-showdown@0.11.11). Cada forma listada
 * precisa ser reconhecida: nenhuma pode cair em 'unknown'.
 */
import { describe, expect, it } from 'vitest';
import { parseLine } from '../src/index';

const OFFICIAL_SAMPLES = [
  '|-ability|p1a: X|Intimidate', '|-activate|p1a: X|Protect', '|-block|p1a: X|Protect|Tackle|p2a: Y',
  '|-boost|p1a: X|atk|2', '|-burst|p1a: X|Necrozma|Ultra Necrozium Z', '|-center', '|-clearallboost',
  '|-clearboost|p1a: X', '|-clearnegativeboost|p1a: X', '|-clearpositiveboost|p2a: Y|p1a: X|move: Haze',
  '|-combine', '|-copyboost|p1a: X|p2a: Y', '|-crit|p1a: X', '|-curestatus|p1a: X|brn', '|-cureteam|p1a: X',
  '|-damage|p1a: X|50/100', '|-endability|p1a: X', '|-enditem|p1a: X|Leftovers', '|-end|p1a: X|Substitute',
  '|-fail|p1a: X|unboost', '|-fieldactivate|move: Trick Room', '|-fieldend|move: Trick Room',
  '|-fieldstart|move: Trick Room', '|-formechange|p1a: X|Mimikyu-Busted|100/100', '|-heal|p1a: X|100/100',
  '|-hint|Some hint', '|-hitcount|p1a: X|3', '|-immune|p1a: X', '|-invertboost|p1a: X', '|-item|p1a: X|Leftovers',
  '|-mega|p1a: X|Charizardite X', '|-message|Some message', '|-miss|p1a: X|p2a: Y', '|-mustrecharge|p1a: X',
  '|-notarget|p1a: X', '|-nothing', '|-prepare|p1a: X|Solar Beam', '|-primal|p1a: X', '|-resisted|p1a: X',
  '|-setboost|p1a: X|atk|2', '|-sethp|p1a: X|50', '|-sideend|p1|Reflect', '|-sidestart|p1|Stealth Rock',
  '|-singlemove|p1a: X|Rage', '|-singleturn|p1a: X|Protect', '|-start|p1a: X|Substitute', '|-status|p1a: X|par',
  '|-supereffective|p1a: X', '|-swapboost|p1a: X|p2a: Y|atk', '|-swapsideconditions', '|-transform|p1a: X|p2a: Y',
  '|-unboost|p1a: X|atk|1', '|-waiting|p1a: X|p2a: Y', '|-weather|RainDance', '|-zbroken|p1a: X', '|-zpower|p1a: X',
  '|cant|p1a: X|par', '|clearpoke', '|detailschange|p1a: X|Mimikyu-Busted, L79, F|100/100',
  '|drag|p1a: X|Pikachu, L50, M|100/100', '|error|[Invalid choice] Can\'t move', '|faint|p1a: X',
  '|gametype|singles', '|gen|9', '|inactive|Battle timer is ON', '|move|p1a: X|Tackle|p2a: Y',
  '|player|p1|Alice|avatar|1500', '|poke|p1|Pikachu, L50, M|item', '|rated', '|rated|Ranked battle',
  '|replace|p1a: X|Zoroark, L84, M|100/100', '|request|{}', '|rule|Species Clause: Limit one of each Pokémon',
  '|start', '|swap|p1a: X|1', '|switch|p1a: X|Pikachu, L50, M|100/100', '|teampreview', '|teamsize|p1|6',
  '|tie', '|tier|[Gen 9] Random Battle', '|turn|3', '|upkeep', '|win|Alice',
];

describe('cobertura do protocolo oficial (SIM-PROTOCOL.md)', () => {
  it.each(OFFICIAL_SAMPLES)('reconhece %s sem cair em unknown', (line) => {
    expect(parseLine(line).type).not.toBe('unknown');
  });

  it('linhas inventadas continuam desconhecidas', () => {
    expect(parseLine('|-inventada|p1a: X')).toMatchObject({ type: 'unknown' });
  });
});
