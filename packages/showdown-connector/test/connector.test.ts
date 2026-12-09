import { afterEach, describe, expect, it } from 'vitest';
import { WebSocketServer, type WebSocket as WS } from 'ws';
import { ShowdownConnector } from '../src/index';

interface Harness {
  url: string;
  received: string[];
  clients: WS[];
  close: () => Promise<void>;
}

async function startServer(): Promise<Harness> {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((r) => wss.once('listening', () => r()));
  const address = wss.address();
  if (typeof address !== 'object' || address === null) throw new Error('sem porta');
  const received: string[] = [];
  const clients: WS[] = [];
  wss.on('connection', (ws) => {
    clients.push(ws);
    ws.on('message', (d) => received.push(d.toString()));
  });
  return {
    url: `ws://127.0.0.1:${address.port}`,
    received,
    clients,
    close: () => new Promise<void>((r) => wss.close(() => r())),
  };
}

const waitFor = async (cond: () => boolean, ms = 3000): Promise<void> => {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error('tempo esgotado');
    await new Promise((r) => setTimeout(r, 10));
  }
};

let harness: Harness | undefined;
let connector: ShowdownConnector | undefined;
afterEach(async () => {
  connector?.close();
  await harness?.close();
  connector = undefined;
  harness = undefined;
});

describe('ShowdownConnector (WebSocket real em loopback)', () => {
  it('recebe mensagens de protocolo com a sala correta', async () => {
    harness = await startServer();
    connector = new ShowdownConnector({ url: harness.url });
    const got: { room: string | null; line: string }[] = [];
    connector.onMessage((m) => got.push(m));
    await connector.connect();
    await waitFor(() => harness!.clients.length === 1);
    harness.clients[0]!.send('>battle-gen9ou-42\n|turn|1\n|move|p1a: A|Tackle|p2a: B');
    await waitFor(() => got.length === 2);
    expect(got[0]).toEqual({ room: 'battle-gen9ou-42', line: '|turn|1' });
  });

  it('envia apenas join/leave no formato roomid|/comando', async () => {
    harness = await startServer();
    connector = new ShowdownConnector({ url: harness.url });
    await connector.connect();
    connector.join('battle-gen9ou-42');
    connector.leave('battle-gen9ou-42');
    await waitFor(() => harness!.received.length === 2);
    expect(harness.received).toEqual([
      '|/join battle-gen9ou-42',
      'battle-gen9ou-42|/leave',
    ]);
  });

  it('não expõe nenhum método capaz de enviar decisões de batalha', () => {
    const methods = Object.getOwnPropertyNames(ShowdownConnector.prototype).sort();
    // `transmit` é privado e só é chamado por join/leave (allowlist).
    expect(methods).toEqual(
      ['close', 'connect', 'join', 'leave', 'onMessage', 'transmit', 'constructor'].sort(),
    );
    for (const forbidden of ['choose', 'move', 'switch', 'send', 'team']) {
      expect(methods).not.toContain(forbidden);
    }
  });

  it('bloqueia qualquer tentativa de enviar comando de decisão via allowlist', async () => {
    harness = await startServer();
    connector = new ShowdownConnector({ url: harness.url });
    await connector.connect();
    const transmit = (connector as unknown as { transmit(p: string): void }).transmit.bind(connector);
    expect(() => transmit('battle-gen9ou-42|/choose move 1')).toThrow(/não permitida/);
    expect(() => transmit('battle-gen9ou-42|/move 1')).toThrow(/não permitida/);
    expect(() => transmit('|/join a; /choose move 1')).toThrow(/não permitida/);
    expect(harness.received).toEqual([]);
  });

  it('rejeita salas com caracteres inválidos', async () => {
    harness = await startServer();
    connector = new ShowdownConnector({ url: harness.url });
    await connector.connect();
    expect(() => connector!.join('sala com espaço')).toThrow();
    expect(() => connector!.join('../etc')).toThrow();
  });
});

/**
 * Integração com um servidor Pokémon Showdown REAL.
 * Ativa somente quando SHOWDOWN_TEST_URL está definida, por exemplo:
 *   SHOWDOWN_TEST_URL=ws://127.0.0.1:8000/showdown/websocket npm test
 * Sem a variável, o bloco é marcado como pulado (não conta como aprovado).
 */
describe.skipIf(!process.env.SHOWDOWN_TEST_URL)('integração com servidor Showdown real', () => {
  it('entra no lobby, recebe o estado da sala e sai', async () => {
    connector = new ShowdownConnector({ url: process.env.SHOWDOWN_TEST_URL! });
    const lines: string[] = [];
    connector.onMessage((m) => lines.push(m.line));
    await connector.connect();
    await waitFor(() => lines.some((l) => l.startsWith('|challstr|')));
    connector.join('lobby');
    // O lobby não tem cabeçalho obrigatório (PROTOCOL.md): procuramos pelo conteúdo.
    await waitFor(() => lines.includes('|init|chat'));
    expect(lines).toContain('|title|Lobby');
    connector.leave('lobby');
    await waitFor(() => lines.includes('|deinit'));
  }, 20000);
});
