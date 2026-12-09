/**
 * Enquadramento das mensagens do servidor Pokémon Showdown (ver PROTOCOL.md).
 *
 * Um frame pode conter vários blocos. Um bloco começa com `>ROOMID`, seguido
 * de linhas que começam com `|`. O cabeçalho PODE ser omitido para o lobby e
 * para mensagens globais; nesse caso o frame sozinho não distingue os dois.
 */

export interface ServerMessage {
  /**
   * Sala de origem.
   * - string: cabeçalho `>ROOMID` presente.
   * - null: cabeçalho omitido, ou seja, lobby OU global (ambíguo pelo protocolo).
   */
  room: string | null;
  /** Linha de protocolo, ex.: `|move|p1a: Pikachu|Volt Tackle|p2a: Charizard`. */
  line: string;
}

export function parseFrame(frame: string): ServerMessage[] {
  const messages: ServerMessage[] = [];
  let room: string | null = null;
  for (const raw of frame.split('\n')) {
    if (raw.startsWith('>')) {
      room = raw.slice(1);
      continue;
    }
    if (raw.length === 0) continue;
    messages.push({ room, line: raw });
  }
  return messages;
}
