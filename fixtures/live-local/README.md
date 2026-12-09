# Logs reais de servidor Showdown local

Gerados pelo servidor oficial `pokemon-showdown@0.11.11`, executado
localmente (sem conexão com o Showdown público e sem ladder).

- `battle-gen9randombattle-2.log`: Random Battle entre dois clientes de teste
  (`BotA`, `BotB`). Os times são aleatórios do próprio servidor. As decisões
  foram feitas por um harness de teste que envia `/choose` no servidor local,
  apenas para completar a partida. Esse harness **não faz parte** do conector
  nem do LIVE COACH.
- Linhas `|init|`, `|title|`, `|deinit|` e `|request|` são mantidas como o servidor
  as envia. Somente o fluxo de um cliente foi gravado, para não duplicar linhas.

Esses logs são **reais** (não sintéticos), mas não são replays de jogadores
humanos. Não usar para estatísticas de meta.
