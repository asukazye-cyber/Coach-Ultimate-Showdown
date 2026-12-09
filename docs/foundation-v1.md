# Foundation v1.0 — status e evidências

Data: 2026-12-09. Escopo: Fase 1 (Foundation e integração).

## Critérios da proposta e situação

| # | Critério | Situação | Evidência |
|---|---|---|---|
| 1 | Parser testado com fixtures reais do simulador | **Cumprido** | `packages/battle-parser/test`, `packages/simulator-adapter/test/simulator.test.ts`: log completo sem linhas `unknown` |
| 2 | Estado com proveniência revelado/inferido/desconhecido | **Cumprido** | `packages/battle-state/test/state.test.ts` (item adversário permanece `unknown`) |
| 3 | Conector WebSocket em modo fixture e modo live | **Cumprido (fixture e servidor local)**; **não testado** contra `play.pokemonshowdown.com` | `connector.test.ts`; integração com servidor oficial local (ver abaixo) |
| 4 | Partidas com mesma seed produzem o mesmo log | **Cumprido** | `simulator.test.ts` e `fixtures.test.ts` (comparação com arquivos gravados) |
| 5 | Nenhum caminho de decisão automática no LIVE COACH | **Cumprido na camada de conector** | teste da superfície pública e da allowlist. O LIVE COACH ainda não existe. |
| 6 | Interface React de estado somente leitura | **Pendente** | não implementada |
| 7 | Documentação de arquitetura, limitações e critérios | **Cumprido nesta versão** | este arquivo e `docs/adr/0001-foundation-architecture.md` |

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

- `|/join lobby` (sem prefixo de sala) retorna `|init|chat` e `|title|Lobby`.
  A forma `lobby|/join lobby` falha com popup de erro. O código foi corrigido.
- Mensagens do lobby chegam sem cabeçalho `>ROOMID`, como prevê `PROTOCOL.md`.
- `lobby|/leave` retorna `|deinit`.

## Limitações conhecidas

- **Sem acesso ao Showdown público** a partir deste sandbox
  (`play.pokemonshowdown.com` fora da allowlist). A conexão real a esse
  servidor não foi testada.
- **Sem batalha ao vivo ponta a ponta** (entrar em sala de batalha e parsear
  um fluxo real de servidor). O parser foi validado com logs do simulador, que
  usa o mesmo motor do servidor, mas não com captura de sala de batalha.
- **Somente singles** e **times explícitos** (sem geração aleatória).
- **Sem replays reais**: ver `docs/adr/0001` (seção Dados).
- **Parser cobre um subconjunto** do protocolo. Mensagens como `|replace|`,
  `|detailschange|` e `|-activate|` com efeitos ainda não modelados são
  `info` ou `unknown`.
- **Sem SQLite, sem Python, sem busca**: fora do escopo desta fase.
- **Estado mutável**: clonagem explícita necessária para busca (Fase 3).

## Próximos passos

Fechar a Fase 1 exige o critério 6 (interface React de leitura). Depois, a
Fase 2 (Battle Intelligence) só começa com os critérios desta fase cumpridos.
