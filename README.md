# Coach-Ultimate-Showdown

Plataforma independente de inteligência competitiva Pokémon, integrada ao
Pokémon Showdown. Estado atual: **Fase 1 (Foundation) concluída** e **Fase 2 (Battle Intelligence)
concluída**. Veja `docs/foundation-v1.md` e `docs/phase-2.md` para critérios,
evidências e limitações.

## Estrutura

```
packages/
  data/                 dados por geração (@pkmn/dex)
  battle-parser/        protocolo do Showdown → eventos tipados
  battle-state/         estado com proveniência revelado/inferido/desconhecido
  simulator-adapter/    batalhas offline com @pkmn/sim (seed fixa)
  showdown-connector/   WebSocket somente leitura (join/leave)
  damage-engine/        dano com @smogon/calc, faixas sobre incerteza (Fase 2)
  speed-engine/         velocidade com faixas e ordem indeterminada (Fase 2)
apps/live-coach/        interface React somente leitura (Vite)
fixtures/synthetic/     logs SINTÉTICOS versionados com metadados
fixtures/live-local/    logs REAIS de servidor Showdown local (não ladder)
docs/                   ADRs e status da fase
```

## Uso

```bash
npm install
npm test              # testes unitários (integração local é pulada sem servidor)
npm run typecheck
npm run live-coach    # prévia da interface somente leitura (porta 5173)
npm run fixtures:regenerate   # somente se o simulador mudar de propósito
```

Integração com servidor Showdown local (opcional; o teste recusa hosts que não sejam localhost):

```bash
cd <instalação de pokemon-showdown@0.11.11>
node pokemon-showdown start --no-security        # porta 8000
SHOWDOWN_TEST_URL=ws://127.0.0.1:8000/showdown/websocket npm test
```

## Princípios

- Hipótese nunca é apresentada como informação revelada.
- Dados sempre com geração explícita.
- Nenhum caminho de código envia decisões de batalha pelo conector.
- Logs de teste são sintéticos e rotulados; não há replays de jogadores aqui.
