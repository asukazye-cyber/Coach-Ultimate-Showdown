/**
 * Conector WebSocket de leitura para o Pokémon Showdown.
 *
 * GARANTIA DE SEGURANÇA: as mensagens de saída são restritas a `join` e
 * `leave`. Não existe método para enviar decisões de batalha (`/choose`,
 * `/move`, `/switch`, `/team`, `/undo`). Isso impede, por construção, que o
 * LIVE COACH jogue automaticamente em ladder pública.
 */
import WebSocket from 'ws';
import { parseFrame, type ServerMessage } from './frames';

export type MessageHandler = (message: ServerMessage) => void;

export interface ConnectorOptions {
  url: string;
  /** Permite injetar implementação de WebSocket (testes). */
  webSocketImpl?: typeof WebSocket;
}

/** Formatos permitidos: `|/join sala` ou `sala|/leave`, com sala em [a-z0-9-]. */
const ALLOWED_OUTBOUND = /^(\|\/join [a-z0-9-]+|[a-z0-9-]+\|\/leave)$/;

function assertRoom(room: string): void {
  if (!/^[a-z0-9-]+$/.test(room)) throw new Error(`Sala inválida: ${room}`);
}

export class ShowdownConnector {
  private socket: WebSocket | undefined;
  private readonly handlers = new Set<MessageHandler>();
  private readonly impl: typeof WebSocket;

  constructor(private readonly options: ConnectorOptions) {
    this.impl = options.webSocketImpl ?? WebSocket;
  }

  onMessage(handler: MessageHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = new this.impl(this.options.url);
      this.socket = socket;
      socket.on('open', () => resolve());
      socket.on('error', (err) => reject(err));
      socket.on('message', (data) => {
        const frame = typeof data === 'string' ? data : data.toString('utf8');
        for (const message of parseFrame(frame)) {
          for (const handler of this.handlers) handler(message);
        }
      });
    });
  }

  /**
   * Entra numa sala. Protocolo: comandos globais são enviados sem prefixo de
   * sala (`|/join sala`); o servidor confirma com `|init|` e `|title|`.
   */
  join(room: string): void {
    assertRoom(room);
    this.transmit(`|/join ${room}`);
  }

  /** Sai de uma sala. Comandos de sala são enviados com prefixo (`sala|/leave`). */
  leave(room: string): void {
    assertRoom(room);
    this.transmit(`${room}|/leave`);
  }

  /** Único ponto de envio, com allowlist de formatos. Qualquer outra mensagem é rejeitada. */
  private transmit(payload: string): void {
    if (!ALLOWED_OUTBOUND.test(payload)) {
      throw new Error(`Mensagem de saída não permitida: ${payload}`);
    }
    const socket = this.socket;
    if (!socket || socket.readyState !== this.impl.OPEN) {
      throw new Error('Conexão não está aberta.');
    }
    socket.send(payload);
  }

  close(): void {
    this.socket?.close();
    this.socket = undefined;
  }
}
