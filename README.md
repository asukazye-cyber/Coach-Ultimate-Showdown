# Coach-Ultimate-Showdown

Plataforma independente de inteligência competitiva Pokémon, integrada ao
Pokémon Showdown. Estado atual: **Fase 1 (Foundation) em andamento**. Veja
`docs/foundation-v1.md` para critérios, evidências e limitações.

## Estrutura

```
packages/
  data/                 dados por geração (@pkmn/dex)
  battle-parser/        protocolo do Showdown → eventos tipados
  battle-state/         estado com proveniência revelado/inferido/desconhecido
  simulator-adapter/    batalhas offline com @pkmn/sim (seed fixa)
  showdown-connector/   WebSocket somente leitura (join/leave)
fixtures/synthetic/     logs SINTÉTICOS versionados com metadados
docs/                   ADRs e status da fase
```

## Uso

```bash
npm install
npm test              # testes unitários e de integração local
npm run typecheck
npm run fixtures:regenerate   # somente se o simulador mudar de propósito
```

Integração com servidor Showdown real (opcional):

```bash
SHOWDOWN_TEST_URL=ws://127.0.0.1:8000/showdown/websocket npm test
```

## Princípios

- Hipótese nunca é apresentada como informação revelada.
- Dados sempre com geração explícita.
- Nenhum caminho de código envia decisões de batalha pelo conector.
- Logs de teste são sintéticos e rotulados; não há replays de jogadores aqui.
