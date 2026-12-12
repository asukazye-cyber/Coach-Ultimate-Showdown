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
