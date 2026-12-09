# Foundation v1.0 — status e evidências

Data: 2026-12-09. Escopo: Fase 1 (Foundation e integração).

## Critérios da proposta e situação

| # | Critério | Situação | Evidência |
|---|---|---|---|
| 1 | Parser testado com fixtures reais | **Cumprido** | logs reais do servidor oficial local (`fixtures/live-local`), cobertura de todas as mensagens de `sim/SIM-PROTOCOL.md` (`coverage.test.ts`) e logs do simulador |
| 2 | Estado com proveniência revelado/inferido/desconhecido | **Cumprido** | `packages/battle-state/test/state.test.ts` (item adversário permanece `unknown`) |
| 3 | Conector WebSocket em modo fixture e modo live | **Cumprido no servidor oficial local**; **não testado** contra `play.pokemonshowdown.com` (fora da allowlist do sandbox) | `connector.test.ts`; `live-battle.test.ts` (espectador acompanha partida real até `|win|`) |
| 4 | Partidas com mesma seed produzem o mesmo log | **Cumprido** | `simulator.test.ts` e `fixtures.test.ts` (comparação com arquivos gravados) |
| 5 | Nenhum caminho de decisão automática no LIVE COACH | **Cumprido na camada de conector** | teste da superfície pública e da allowlist. O LIVE COACH ainda não existe. |
| 6 | Interface React de estado somente leitura | **Cumprido** | `apps/live-coach` (Vite + React). Testes em `apps/live-coach/test`: sem controles de decisão no HTML, proveniência exibida, desconhecidos não inventados |
| 7 | Documentação de arquitetura, limitações e critérios | **Cumprido nesta versão** | este arquivo e `docs/adr/0001-foundation-architecture.md` |

## Batalha real verificada (servidor oficial local)

- Duas partidas Random Battle foram disputadas entre clientes de teste no
  `pokemon-showdown@0.11.11` local. Uma delas está versionada em
  `fixtures/live-local/battle-gen9randombattle-2.log` (42 turnos, vencedor BotA).
- O teste `live-battle.test.ts` executa uma partida nova, observa a sala com o
  `ShowdownConnector` como espectador, e exige que o parser e o estado cheguem
  ao fim sem nenhuma linha desconhecida.
- Recusa-se a rodar fora de `localhost`.
- **Estabilidade:** 12 de 12 execuções do teste ao vivo passaram após a correção.
  Antes da correção, ele falhou de forma intermitente: faltavam mensagens do
  protocolo (`-hitcount`, entre outras). A correção veio da lista oficial de
  mensagens, não de ajuste de teste.

## Como verificar

```bash
npm install
npm test                      # 45 passam, 1 pulado (integração sem servidor)
npm run typecheck             # sem erros
SHOWDOWN_TEST_URL=ws://127.0.0.1:8000/showdown/websocket npm test   # 46 passam
```

Para o teste de integração, rode um servidor Pokémon Showdown local
(pacote `pokemon-showdown@0.11.11`, `node pokemon-showdown start --no-security`,
porta 8000). Ele foi executado nesta sessão e o teste passou.

## Achados verificados contra o servidor oficial

- O log real trouxe 6 linhas não reconhecidas (`init`, `title`, `detailschange`).
  Foram tratadas: `init/title/deinit` como informativas; `detailschange` como
  mudança de espécie no estado.
- Uma sonda inicial gravou o fluxo de dois clientes e duplicou o cabeçalho da
  sala. A captura foi refeita gravando somente um cliente. Esse erro estava no
  harness de teste, não no parser.

- `|/join lobby` (sem prefixo de sala) retorna `|init|chat` e `|title|Lobby`.
  A forma `lobby|/join lobby` falha com popup de erro. O código foi corrigido.
- Mensagens do lobby chegam sem cabeçalho `>ROOMID`, como prevê `PROTOCOL.md`.
- `lobby|/leave` retorna `|deinit`.

## Limitações conhecidas

- **Sem acesso ao Showdown público** a partir deste sandbox
  (`play.pokemonshowdown.com` fora da allowlist). A conexão a esse servidor não foi
  testada. O teste ao vivo usa o servidor oficial local.
- **Interface somente leitura**: a prévia mostra logs colados ou o exemplo
  real. Ainda não recebe a batalha em tempo real pelo conector.
- **Somente singles** e **times explícitos** no simulador (sem geração aleatória
  própria).
- **Sem replays de jogadores reais**: ver `docs/adr/0001` (seção Dados).
- **Mensagens válidas sem modelagem** (`-activate`, `-hitcount`, `swap`,
  `-transform`, `-block`, entre outras) entram como `info`. Não alteram o estado.
  Isso é intencional e documentado, não é descarte.
- **`replace`** (ilusão) e **`-transform`**: `replace` atualiza a espécie. `-transform`
  ainda não altera o estado.
- **Sem SQLite, sem Python, sem busca**: fora do escopo desta fase.
- **Estado mutável**: clonagem explícita necessária para busca (Fase 3).

## Status

Todos os critérios 1 a 7 estão cumpridos com evidência nesta branch, com a
ressalva do teste contra o Showdown público (bloqueado pelo sandbox).

## Próximos passos

Fase 2 (Battle Intelligence): cálculo de dano, velocidade e avaliação de
jogadas, usando bibliotecas oficiais já disponíveis (ex.: `@smogon/calc`).
Nenhuma recomendação de jogada será enviada automaticamente: o LIVE COACH
apenas sugere.
