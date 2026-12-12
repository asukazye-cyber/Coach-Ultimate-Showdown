// Grava uma Random Battle entre dois bots NO SERVIDOR LOCAL (pokemon-showdown 0.11.11).
// Não conecta ao Showdown público nem à ladder. Os bots só escolhem `default`.
// Grava as linhas da sala como BotA as recebe, a partir de |init|.
//
// Uso: node tools/live-local/record-battle.mjs <saida.log> [url]
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';

const out = process.argv[2];
const url = process.argv[3] ?? 'ws://localhost:8000/showdown/websocket';
if (!out) throw new Error('Informe o arquivo de saída.');

const FORMAT = 'gen9randombattle';
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 150_000);

function connect(name, onMessage) {
  const ws = new WebSocket(url);
  const send = (msg) => ws.send(msg);
  ws.on('message', (data) => {
    const text = data.toString();
    let room = '';
    let lines = text.split('\n');
    if (lines[0].startsWith('>')) {
      room = lines[0].slice(1);
      lines = lines.slice(1);
    }
    for (const line of lines) onMessage(room, line, send);
  });
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve({ ws, send }));
    ws.once('error', reject);
  });
}

const battleLines = [];
let battleRoom = null;
let finished = false;
let resolveDone;
const done = new Promise((r) => (resolveDone = r));

let challenged = false;
let accepted = false;
const botA = { name: 'BotA', loggedIn: false };
const botB = { name: 'BotB', loggedIn: false };

function handler(bot, isRecorder) {
  return (room, line, send) => {
    if (process.env.DEBUG) console.error(bot.name, room || '-', line.slice(0, 160));
    if (line.startsWith('|challstr|') && !bot.loggedIn) {
      // Sem servidor de login: guest com nome fixo.
      send(`|/trn ${bot.name},0,`);
      return;
    }
    if (line.startsWith('|updateuser|') && line.includes(bot.name) && !bot.loggedIn) {
      bot.loggedIn = true;
      bot.send = send;
      // Só o BotA desafia, e só depois que os dois estão logados.
      if (bot.name === 'BotB' && botA.loggedIn && !challenged) {
        challenged = true;
        setTimeout(() => botA.send(`|/challenge BotB, ${FORMAT}`), 300);
      }
      if (bot.name === 'BotA' && botB.loggedIn && !challenged) {
        challenged = true;
        setTimeout(() => send(`|/challenge BotB, ${FORMAT}`), 300);
      }
      return;
    }
    // Aceita o desafio recebido por BotB.
    if (bot.name === 'BotB' && /^\|pm\| ?BotA\| ?BotB\|\/challenge /.test(line) && !accepted) {
      accepted = true;
      send(`|/accept BotA`);
      return;
    }
    if (room.startsWith('battle-')) {
      if (isRecorder && battleRoom === null && line === '|init|battle') battleRoom = room;
      if (isRecorder && battleRoom === room) {
        battleLines.push(line);
        if (line.startsWith('|win|') || line === '|tie|') {
          finished = true;
          resolveDone();
        }
      }
      if (line.startsWith('|request|')) {
        let wait = false;
        try {
          wait = JSON.parse(line.slice('|request|'.length) || '{}').wait === true;
        } catch {
          wait = false;
        }
        if (!wait) send(`${room}|/choose default`);
      }
    }
  };
}

const a = await connect('BotA', handler(botA, true));
botA.send = a.send;
const b = await connect('BotB', handler(botB, false));
botB.send = b.send;

const timer = setTimeout(() => resolveDone(), TIMEOUT_MS);
await done;
clearTimeout(timer);

a.ws.close();
b.ws.close();

if (!finished || battleLines.length === 0) {
  console.error('Batalha não terminou no tempo limite.');
  process.exit(2);
}
writeFileSync(out, battleLines.join('\n') + '\n');
console.log(`OK: ${battleLines.length} linhas em ${out} (sala ${battleRoom})`);
