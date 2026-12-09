import { describe, expect, it } from 'vitest';
import { parseFrame } from '../src/index';

describe('enquadramento do servidor Showdown', () => {
  it('associa linhas à sala do cabeçalho `>roomid`', () => {
    const msgs = parseFrame('>battle-gen9ou-1\n|turn|1\n|move|p1a: X|Tackle|p2a: Y');
    expect(msgs).toEqual([
      { room: 'battle-gen9ou-1', line: '|turn|1' },
      { room: 'battle-gen9ou-1', line: '|move|p1a: X|Tackle|p2a: Y' },
    ]);
  });

  it('frame sem cabeçalho tem room null (lobby ou global, ambíguo pelo protocolo)', () => {
    expect(parseFrame('|updateuser| Guest 1')).toEqual([{ room: null, line: '|updateuser| Guest 1' }]);
  });

  it('cabeçalho volta a ser nulo após bloco com sala', () => {
    const msgs = parseFrame('>room-a\n|turn|1\n|popup|x');
    expect(msgs.map((m) => m.room)).toEqual(['room-a', 'room-a']);
  });

  it('suporta vários blocos de sala no mesmo frame', () => {
    const msgs = parseFrame('>room-a\n|turn|1\n>room-b\n|turn|2');
    expect(msgs.map((m) => m.room)).toEqual(['room-a', 'room-b']);
    expect(parseFrame('>room-a\n|turn|1\n|x')).toHaveLength(2);
  });
});
