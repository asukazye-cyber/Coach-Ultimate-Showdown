# Logs reais de servidor Showdown local

Gerados pelo servidor oficial `pokemon-showdown@0.11.11`, executado
**localmente** (sem conexão com o Showdown público e sem ladder).

- `battle-gen9randombattle-2.log`: Random Battle `[Gen 9] Random Battle` entre dois
  bots de teste (`BotA`, `BotB`). Times aleatórios do próprio servidor.
  Vencedor: `BotB`, 19 turnos, 34 movimentos, 31 danos, 8 desmaios.
- Gravado por `tools/live-local/record-battle.mjs`. Os bots só enviam
  `/choose default` no servidor local. Esse harness **não faz parte** do conector
  nem do LIVE COACH.
- Somente o fluxo de `BotA` foi gravado, para não duplicar `|init|`.

**Histórico:** a gravação anterior (42 turnos, vencedor `BotA`) estava no
workspace, mas foi perdida: o arquivo é ignorado pelo Git (`*.log`) e nunca foi
commitado, e o servidor/harness em `/tmp` também desapareceram. Esta gravação a
substitui. Os valores dependentes do arquivo foram atualizados nos testes com
comentário explicando a origem.

Esses logs são **reais** (não sintéticos), mas não são replays de jogadores
humanos. Não usar para estatísticas de meta.

**Versionamento:** o arquivo `*.log` continua ignorado pelo Git. Para regenerar,
inicie o servidor local (`pokemon-showdown start --no-security --port 8000`) e rode
`node tools/live-local/record-battle.mjs fixtures/live-local/battle-gen9randombattle-2.log`.
