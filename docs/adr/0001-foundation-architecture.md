# ADR 0001 — Arquitetura da Foundation (Fase 1)

Status: aceita para a Fase 1. Data: 2026-12-09.

## Contexto

O repositório continha apenas um `README.md`. O projeto Coach v5 (Ruby,
`BattleSync.active_context.foe_party`) não está disponível no ambiente e não
foi usado. Não há replays oficiais acessíveis no sandbox (ver "Dados").

## Decisões

1. **Monorepo com npm workspaces, TypeScript estrito.** Pacotes em `packages/*`
   com nome `@coach/*`. Os pacotes expõem `src/index.ts` diretamente
   (`exports` aponta para TS); testes e typecheck rodam sem etapa de build.
   *Consequência:* ainda não há artefatos `dist/`; será necessário um passo de
   build antes de publicar ou executar fora do Vitest.

2. **Simulador oficial em vez de reimplementação.** `@pkmn/sim` (MIT, versão
   fixada em 0.11.2) executa as batalhas. Nenhuma regra de dano ou ordem de
   turnos foi reescrita. As fontes de dados vêm de `@pkmn/dex` (MIT).

3. **Geração explícita.** Toda consulta de dados recebe a geração. A validação
   usa `introducedGen <= gen`, não o `exists` do `@pkmn/dex`, que é verdadeiro
   para espécies introduzidas depois (ex.: Umbreon em geração 1).

4. **Proveniência em todo campo do estado.** Cada campo é `revealed`,
   `inferred` ou `unknown`. Hipóteses nunca são gravadas como `revealed`. Ex.:
   o item de um Pokémon adversário permanece `unknown` até ser observado.

5. **Parser com três categorias.** Eventos tipados; `info` para mensagens
   válidas sem modelagem (ex.: `-crit`, `upkeep`); `unknown` para o resto,
   preservado em `unknownLines`. Nada é descartado em silêncio.

6. **Conector somente leitura, por construção.** A única saída permitida é
   `|/join sala` e `sala|/leave`, validada por regex em um único ponto
   (`transmit`). Não há método para `/choose`, `/move`, `/switch`, `/team` ou
   `/undo`. Um teste verifica a superfície pública e a rejeição de comandos de
   decisão. Isso garante que o LIVE COACH não jogue em ladder pública.

7. **Enquadramento de sala conforme `PROTOCOL.md`.** O cabeçalho `>ROOMID` pode
   ser omitido para lobby e global. Por isso `room` é `null` nesses casos, e
   não `''`, pois o protocolo não permite distinguir os dois só pelo frame.

8. **Estado mutável com clonagem explícita.** `applyEvent` muta por desempenho.
   `cloneBattleState` existe para busca em árvore (Fase 3).

9. **Mensagens do protocolo cobertas pela lista oficial.** A cobertura é
   verificada contra `sim/SIM-PROTOCOL.md` (teste `coverage.test.ts`). Mensagens
   válidas sem modelagem viram `info`, nunca `unknown`.

10. **Interface React somente leitura.** Funções puras (`view-model.ts`)
    separadas dos componentes. Nenhum controle de decisão. Os testes verificam a
    ausência de botões e de comandos de decisão no HTML.

11. **Adiados:** SQLite (Node 22 traz `node:sqlite` experimental; a escolha
    definitiva fica para quando houver persistência) e Python/ML (Fase 6).

## Dados

- Logs reais versionados em `fixtures/live-local/` vêm de partidas entre
  clientes de teste no servidor oficial local. São reais, mas não replays de
  jogadores humanos.
- Não há repositório público de replays identificado nem acessível: não
  encontrei `smogon/pokemon-showdown-replays` (404); `replay.pokemonshowdown.com`
  está fora da allowlist do sandbox. `jamesrcode/project-red-data` não tem
  licença declarada e contém estatísticas agregadas, não replays brutos.
- Logs de teste são **sintéticos**, gerados pelo `@pkmn/sim` com seed fixa,
  e marcados `"synthetic": true` em `fixtures/synthetic/battles/*.json`.

## Alternativas consideradas

- **Reescrever o simulador em TypeScript:** rejeitado; alto risco de divergência
  de regras e não é necessário para a Fase 1.
- **Usar `@pkmn/randoms` para times aleatórios:** adiado; a Fase 1 usa times
  explícitos para determinismo.
- **`poke-env` (Python) como base:** não adotado agora; a Fase 6 avaliará.
