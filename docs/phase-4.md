# Fase 4 — Live Coach (4a: sugestão no turno, sem envio)

## Escopo desta etapa

Um motor que **sugere** a jogada do próprio jogador a cada decisão, a partir do
fluxo de mensagens que chega ao cliente dele. Pacote: `packages/coach-engine`
(`@coach/coach-engine`, classe `CoachSession`).

Regras de produto (confirmadas pelo usuário):
- **LIVE COACH sugere, nunca envia.** Não há transporte nem método de envio na
  sessão. Não automatiza ladder pública.
- A sugestão aparece para o jogador, que decide e envia pelo próprio cliente.

### Por que a sugestão depende do pedido do próprio jogador

`|request|` (com os golpes disponíveis) só chega ao cliente do jogador que decide.
Um observador (espectador) não recebe esse pedido. Logo, o Live Coach **só funciona
no fluxo de quem joga**, e não para espiar partidas de terceiros. Isto é uma
restrição de protocolo, confirmada no log real (`|request|` aparece só para o lado
que decide).

### Fluxo

1. Cada linha do protocolo é aplicada ao estado (`applyEvent`).
2. Em cada `|request|` que pede decisão, a sessão monta a entrada de um turno
   (`duelFromState`) com: nosso HP e Speed **exatos** (do pedido), nosso item
   (revelado pelo pedido), golpes utilizáveis (sem desabilitados, sem status, sem
   golpes fora do banco).
3. Roda a busca de um turno (`searchTurn`, Fase 3a) e produz um `Advice`.

## Critérios objetivos (4a)

1. **Somente sugere**: a sessão não tem transporte e nenhum método de envio. Verificado por teste de API.
2. **Um conselho por pedido de decisão** no log real: número de conselhos = número de pedidos que não são de espera. Verificado.
3. **Trocas forçadas e prévia de time** viram "pulado" com motivo explícito, nunca uma jogada. Verificado no log real (5 trocas forçadas).
4. **Jogada sugerida é legal**: está entre os golpes do próprio pedido e não está desabilitada. Verificado no log real.
5. **Sem resposta observada do adversário** → `opponentModelled = false` e suposição explícita "sem resposta modelada". Verificado.
6. **Velocidade exata do próprio jogador** é usada quando o pedido a informa e é declarada como revelada (não como faixa). Verificado.
7. **Robustez**: falha de cálculo ou espécie desconhecida vira "pulado" com motivo, e a sessão segue recebendo linhas. Verificado.
8. **Tempo real**: partida jogada no servidor local (`pokemon-showdown@0.11.11`), recebida linha a linha pelo coach, termina com `|win|`. Verificado em 5 execuções seguidas, todas aprovadas.
9. Testes e typecheck limpos.

## Problemas encontrados e corrigidos nesta etapa

- **Forma cosmética derrubava a sessão ao vivo.** Em uma partida real, o adversário
  era `Sawsbuck-Summer`, que o `@smogon/calc` não reconhece pelo nome. A exceção
  acontecia dentro do fluxo de mensagens e interrompia as linhas seguintes do mesmo
  quadro. Correção: formas **cosméticas** (listadas em `cosmeticFormes` da espécie
  base, com as mesmas estatísticas) passam a usar a espécie base (`calcSpeciesName`).
  Formas reais (ex.: `Deoxys-Attack`) mantêm o próprio nome. Teste dedicado.
- **Falha de cálculo não derruba mais o coach**: vira "pulado" com motivo.
- **Suposição de Speed exata não aparecia** no conselho (o motor de velocidade não
  repassa suas suposições). Corrigido na ponte, que declara o caso.

## Evidência

Última execução local (Node 22.22.3, sandbox):

- Sem servidor (`npm test`): 230 passam, 3 pulados (os testes de integração ao vivo).
- Com servidor local (`SHOWDOWN_TEST_URL=ws://localhost:8000/showdown/websocket npm test`): **233 passam, 0 pulados**, 19 arquivos.
- `npm run typecheck`: exit 0.
- Teste ao vivo do coach: 5/5 execuções aprovadas.
- Log real gravado (`fixtures/live-local/battle-gen9randombattle-2.log`): 19 turnos, vitória do BotB, 25 pedidos com decisão ou espera; 5 trocas forçadas.

## Limitações

- **Adversário modelado só pelos golpes observados.** Golpes ocultos são ignorados.
  Nos turnos em que o adversário ainda não mostrou golpe ofensivo, a sugestão é só
  "maior dano", marcada com `opponentModelled = false`. Confiança baixa. A modelagem
  de conjuntos prováveis (sets) **não foi implementada**; é o próximo passo técnico.
- **Só um turno de busca** (3a). Multi-turno e atualização de crença seguem na 3b.
- **Golpes de status não têm efeito modelado** (são excluídos e listados).
- **Sem interface de sugestão ainda.** O app `apps/live-coach` continua somente
  leitura, com o log de exemplo. Falta ligar o conselho à interface (4b).
- **Sem ponte WebSocket para o navegador.** A sessão roda em Node; levar o conselho
  para a tela exige um servidor local intermediário (4b).
- **Não conectado ao Showdown público.** O sandbox bloqueia `play.pokemonshowdown.com`.
  A validação ao vivo foi feita só no servidor local.
- **O log real continua ignorado pelo Git** (`*.log` no `.gitignore`). Para
  regenerar, veja `fixtures/live-local/README.md`. Um clone novo precisa regravar o log
  antes de rodar a suíte de logs reais.

## 4b (parcial): sugestões na interface

- `apps/live-coach/src/advice-view.ts` e `AdvicePanel.tsx`: painel "Sugestões do coach
  (somente leitura)" com uma linha por pedido de decisão, confiança baixa quando o
  adversário não tem golpe observado, motivo de cada pulo e suposições.
- O cálculo roda só ao clicar em "Calcular sugestões do coach" (um log inteiro leva alguns segundos).
- Testes: `apps/live-coach/test/advice.test.tsx` (5 testes). Build de produção ok.
- **Ainda não feito (4b):** ponte WebSocket para atualização ao vivo e conexão de partida
  real na interface. Depende de decisão sobre como o jogador conecta a própria conta (ver mensagem de status).

## Prior de conjuntos da Random Battle (gen 9)

- `packages/data/randbats/gen9-sets.json`: cópia do `sets.json` do pacote
  `pokemon-showdown@0.11.11` (MIT). Ver `packages/data/randbats/README.md`.
- O coach usa esse prior **somente** em `[Gen 9] Random Battle` / `Unrated Random Battle`.
  Cada papel da espécie ativa do adversário vira uma hipótese, com peso uniforme declarado.
  Os golpes observados sempre entram. Em todos os turnos do log real a origem passou a
  ser `prior de conjuntos` (antes, turnos sem golpe observado eram `nenhum`).
- É prior, não fato: a sugestão diz de onde veio. Não há EV nem item no prior.

## Avaliação offline (laboratório, servidor local)

- Script: `packages/coach-engine/test/eval-local.test.ts` (ativo só com `COACH_EVAL_URL`).
  O coach escolhe a jogada; **quem envia é o harness de teste**, no servidor local.
  O coach em si não envia nada. Não é ladder, não conecta ao Showdown público.
- Adversário base: sempre `default` (um jogador trivial).
- Resultado (`docs/evidence/coach-eval-local-v1.json`): **coach 57 × 3 base, em 60 partidas**.
  Taxa 95%, intervalo de Wilson 95%: 86,3%–98,3%.
- Decisões: 1.539 seguindo a sugestão do coach e 271 caindo em `default`
  (principalmente trocas forçadas, que o coach não modela).

### O que esse resultado NÃO prova

- **Não mostra que o coach está no potencial máximo.** O jogador base é trivial. Vencê-lo
  mede que o coach joga de forma razoável, não que é forte.
- Não há baseline mais forte (ex.: "maior dano esperado" pelo próprio motor) nem humanos.
- Não há aprendizado: a busca é escrita à mão. Não existe treino nem ajuste de parâmetros.
- Trocas não são modeladas (são `default` no harness).
- Amostra de 60 partidas em um único formato, em um snapshot de dados.

Próximo passo para medir de verdade: baseline "maior dano esperado" (greedy) e,
depois, comparar variantes do coach contra ele.

## Avaliação offline: versões e resultados (servidor local, sem ladder)

Todas as partidas são Random Battle gen 9 no servidor local `pokemon-showdown@0.11.11`.
O coach escolhe a jogada; o harness de teste envia. O coach não envia nada.

| Versão | Oponente | Partidas | Coach venceu | Taxa | IC95% (Wilson) | Arquivo |
|---|---|---|---|---|---|---|
| v1 (sem troca) | `default` (trivial) | 60 | 57 | 95% | 86–98% | `coach-eval-local-v1.json` |
| v1 (sem troca) | greedy, troca = `default` | 100 | 52 | 52% | 42–62% | `coach-eval-local-vs-greedy-v1.json` |
| v2 (troca por heurística) | greedy, troca = mesma heurística | 100 | 33 | 33% | 25–43% | `coach-eval-local-vs-greedy-v2.json` |

**Como ler a tabela**
- A v1 vs `default` (95%) é enganosa: o oponente é trivial.
- A v1 vs greedy e a v2 vs greedy **não são comparáveis entre si**: na v2 o greedy também
  passou a trocar pela heurística, então ficou mais forte. O confronto válido é a v2:
  **a busca de movimentos perde para "maior dano esperado" com a mesma regra de troca.**
- A v2 fez 489 trocas pela heurística e só 2 caíram no `default` (contra 476 na v1).

**Hipóteses não testadas (não ajustei nada com base neste resultado, para não superajustar):**
- O objetivo da busca (diferença de HP em 1 turno, com resposta do adversário no pior caso
  por hipótese) pode não corresponder a ganhar partidas: o greedy não se preocupa com a
  resposta e pode ganhar pelo ritmo de dano.
- O pior caso sobre o pool inteiro de golpes (prior) pode ser conservador demais.
- A heurística de troca é de 1 turno e também não é validada isoladamente.

**Próximo passo sensato:** separar as duas causas com experimentos controlados (busca só
com golpes observados; objetivo alternativo), sempre com um conjunto de partidas novo
para não ajustar no mesmo resultado. Até lá, o coach **não deve ser apresentado como
superior ao baseline greedy**.

## Variantes do modelo de resposta do adversário (experimento controlado)

Objetivo: testar as hipóteses acima sem mudar o padrão. A variante é opção explícita
(`searchTurn(input, { opponent })` e `new CoachSession({ opponent })`); o padrão continua `worst`
(conservador, igual à 3a/4a).

- `worst` (padrão): mínimo sobre as respostas do adversário, por hipótese.
- `average`: média uniforme sobre as respostas (o adversário joga ao acaso).
- `none`: o adversário não responde; só nosso golpe age (ablação, mede quanto a resposta agrega).

**Protocolo.** Ajuste: 60 partidas por variante contra greedy (troca pela mesma heurística).
Escolhida a variante de maior taxa no ajuste, validação: 100 partidas novas, sem reuso dos
dados de ajuste. O servidor local não aceita semente; a separação é temporal.

| Etapa | Variante | Oponente | Partidas | Coach venceu | Taxa | IC95% (Wilson) | Arquivo |
|---|---|---|---|---|---|---|---|
| ajuste | `worst` | greedy | 60 | 30 | 50% | 38–62% | `coach-eval-greedy-worst-tune.json` |
| ajuste | `average` | greedy | 60 | 31 | 52% | 39–64% | `coach-eval-greedy-average-tune.json` |
| ajuste | `none` | greedy | 60 | 26 | 43% | 32–56% | `coach-eval-greedy-none-tune.json` |
| validação | `average` | greedy | 100 | 54 | 54% | 44–63% | `coach-eval-greedy-average-validate.json` |
| validação | `worst` | greedy | 100 | 44 | 44% | 35–54% | `coach-eval-greedy-worst-validate.json` |

**Como ler a tabela**
- A `none` não foi para validação: ficou atrás no ajuste e o protocolo só valida a melhor.
- A `average` ficou à frente da `worst` em validação por 10 pontos, mas os IC95% se sobrepõem.
  **Isso não prova que `average` é melhor.** Não troquei o padrão com base nisso.
- A `worst` ficou em 50% no ajuste e 44% na validação, contra 33% (100 partidas) da v2 em
  experimento anterior. Mesmo código de busca, amostras diferentes: a variação entre
  amostras de ~60–100 partidas é de pelo menos 10 pontos. Qualquer diferença menor que isso
  não deve ser lida como efeito.

**Hipóteses, situação após o experimento**
1. Minimax conservador é mais pessimista que o necessário: **sugestivo, não confirmado**
   (`average` à frente, sem significância).
2. Adversário joga de forma média, não no pior caso: **mesma evidência da 1**, porque
   `average` é exatamente essa suposição.
3. Resposta modelada agrega valor: **sugestivo** (`none` 43% ≤ `worst` 50% no ajuste),
   sem validação própria.

**Conclusão até aqui.** Nenhuma variante mostrou vantagem sobre o greedy com significância.
O coach ainda **não deve ser apresentado como superior ao baseline greedy**. Os próximos passos
são mais partidas por variante (o intervalo atual é largo demais para 10 pontos) e a validação
da `none` se ela for candidata. Também está em aberto a heurística de troca, que não foi
validada isoladamente.

## Correção: `Deoxys-Normal` no motor de dano

O `@smogon/calc` não aceitava `Deoxys-Normal` e lançava `TypeError` em `new Pokemon`. Isso
derrubava o teste ao vivo (timeout). A causa: `Dex.species.get('Deoxys-Normal')` resolve para a
entrada da base `Deoxys`, e a guarda de `calcSpeciesName` devolvia o nome original sem checar.
Agora, quando o Dex resolve um alias para a própria base, o nome da base é usado. Formas com
entrada própria (ex.: `Arceus-Fire`, que tem stats iguais e tipo diferente) não são trocadas.
Teste ao vivo: 1/1 passa no servidor local.

## Trocas voluntárias no motor de 1 turno (experimento)

Escopo pedido: o coach passa a comparar golpes e trocas a cada turno, com o mesmo motor de 1
turno. Itens e habilidades continuam no cálculo de dano; nada de multi-turno (3b).

**Como funciona.** Cada reserva viva e não ativa é um candidato. Trocar gasta o turno: o
adversário age contra quem entra e nós não causamos dano. O valor usa as mesmas hipóteses,
acurácia e variante do modelo de resposta dos golpes, então troca e golpe estão na mesma escala.
Se o ativo estiver preso (`trapped`), não há troca voluntária. A troca voluntária sai como
`status: 'switch'` com `basis: 'busca de um turno'`; a forçada continua com
`basis: 'heurística de troca forçada'`. A tela mostra os dois rótulos separados.

**Medição** (greedy, servidor local, sem ladder). A etiqueta `sw` é o experimento com a opção
ligada (`COACH_EVAL_SWITCHES=1`; os arquivos `-sw` foram gerados antes da opção existir, com o
mesmo código de troca ligado por padrão).

| Etapa | Variante | Trocas ligadas | Partidas | Coach venceu | Taxa | IC95% | Arquivo |
|---|---|---|---|---|---|---|---|
| ajuste | `worst` | sim | 60 | 25 | 42% | 30–54% | `coach-eval-greedy-worst-tune-sw.json` |
| ajuste | `average` | sim | 60 | 29 | 48% | 36–61% | `coach-eval-greedy-average-tune-sw.json` |
| validação | `average` | sim | 100 | 45 | 45% | 36–55% | `coach-eval-greedy-average-validate-sw.json` |
| validação (sem trocas, mesma variante) | `average` | não | 100 | 54 | 54% | 44–63% | `coach-eval-greedy-average-validate.json` |

**Leitura.**
- Com trocas voluntárias, o coach trocou cerca de 6 vezes por partida (597 trocas voluntárias
  em 100 partidas, além de 397 forçadas). Isso sugere excesso de trocas (ping-pong), não uma
  decisão de troca bem calibrada.
- Na validação, a versão com trocas ficou 9 pontos abaixo da mesma variante sem trocas. Os
  intervalos se sobrepõem, então **não é prova de piora**, mas também **não há ganho**.
- Não houve iteração de heurística em cima dos mesmos dados: a variante e o modelo foram
  fixados antes da validação, como no protocolo anterior.

**Decisão.** Trocas voluntárias ficam **desligadas por padrão** (`voluntarySwitches: false`). O
comportamento padrão é idêntico ao medido antes (sem trocas): com a opção desligada, a lista de
candidatos é vazia e a busca não muda. A opção continua disponível para experimentos.

**Limitações que explicam o resultado (hipóteses, não testadas):**
- Miopia de 1 turno: a troca é avaliada só pelo golpe seguinte do adversário. Não há custo
  de perder o turno de pressão nem de dano acumulado ao longo da partida.
- O greedy não troca voluntariamente. Trocar contra um oponente que só ataca pode gastar turnos
  sem ganho de posição.
- O modelo do adversário usa golpes observados e o prior de papéis; conjuntos reais (itens,
  habilidades) não são conhecidos.

**O que ainda não atende ao pedido.** O coach não considera todos os Pokémon do time em
sequência, não faz busca multi-turno nem atualiza a crença a partir do que é revelado. Esse é o
escopo da 3b, ainda não iniciado. Até lá, o coach **não deve ser apresentado como superior ao
greedy**.
