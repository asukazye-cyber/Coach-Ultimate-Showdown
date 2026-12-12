# Fase 3 — Strategic Search

## Escopo desta etapa (3a)

Busca de **um turno** em duelo 1v1 (sem trocas), com informação oculta:

- **Chance (Expectimax)** sobre hipóteses do adversário (conjunto de sets, com
  pesos). Pesos são um *prior* declarado pelo chamador, não um fato.
- **Minimax** sobre a escolha do adversário, que responde sabendo o nosso golpe.
  Isso é conservador: como os turnos são simultâneos no Showdown, o modelo
  assume o pior caso de resposta. O resultado é um limite inferior de valor.
- **Chance** para acurácia dos golpes e para a ordem de ataque quando a
  velocidade é indeterminada (50/50, declarado como suposição).
- **Decisão robusta**: a busca roda com dano mínimo, médio e máximo. Uma jogada
  só é marcada como robusta se for a melhor nos três cenários.

Fora desta etapa (3b): busca multi-turno, trocas, Monte Carlo Tree Search e
atualização de crença após observar o turno. Multi-turno exige estado de
informação atualizado; não será simulado com a informação do turno anterior
usada como se fosse conhecida.

## Critérios objetivos de conclusão (3a)

1. **Corretude em casos com resposta conhecida**: quando o adversário está com
   1% de HP e somos mais rápidos, qualquer golpe de dano vence (valor +1); com
   golpe de prioridade, vence mesmo sendo mais lento.
2. **Acurácia**: o valor de um golpe de 50% é a média ponderada dos ramos de acerto e erro.
3. **Informação oculta**: a decisão é a maximização de `Σ_h w_h · min_t V(h,u,t)`.
   Verificado contra uma implementação ingênua independente no teste.
4. **Ordem indeterminada** gera chance 50/50, não o resultado mais favorável.
5. **Decisão robusta** reportada para os três modos de dano.
6. **Cache de dano**: a mesma consulta não recalcula o motor. Medido: taxa de acerto
   e ganho de tempo.
7. **Entradas inválidas** (golpe fora do conjunto, pesos zerados, HP fora de 0–1) lançam erro.
8. **Sem caminho de envio ao servidor.** A busca é função pura. Não importa o conector.
9. Testes passando e typecheck limpo.

## Evidência (3a)

Última execução local (Node 22.22.3, Linux do sandbox):

- `npm test`: 198 passam, 2 pulados (suíte de servidor ao vivo sem `SHOWDOWN_TEST_URL`); 14 arquivos de teste aprovados.
- `npm run typecheck`: exit 0.
- Cache de dano (medição local, 1 busca: 3 hipóteses × 4 golpes × 4 golpes do adversário): frio 34,2 ms; quente 1,7 ms; 24 erros e 48 acertos na primeira busca. Não é benchmark geral.

Critérios:

| # | Critério | Situação |
|---|---|---|
| 1 | Casos com resposta conhecida (1%, prioridade, velocidade) | Cumprido (testes `critério 1`) |
| 2 | Acurácia como média ponderada | Cumprido (teste com 70%) |
| 3 | Σ w·min V igual à implementação ingênua | Cumprido (referência independente, ordem fixa) |
| 4 | Ordem indeterminada 50/50 | Cumprido (suposição registrada) |
| 5 | Decisão robusta nos três modos | Cumprido (`robustBest`) |
| 6 | Cache com taxa de acerto e ganho de tempo | Cumprido (medido acima) |
| 7 | Entradas inválidas lançam erro | Cumprido |
| 8 | Função pura, sem envio | Cumprido (não há código de rede no pacote) |
| 9 | Testes e typecheck limpos | Cumprido nesta execução |

Limitações da 3a: um turno; golpes de status ignorados (não há efeito modelado); sem trocas, sem atualização de crença, sem MCTS. A referência ingênua do critério 3 usa ordem fixa (nosso golpe primeiro), o que é menos geral que o motor.

## Ponte estado → busca (3a, complemento)

`packages/strategic-search/src/from-state.ts` (`duelFromState`) monta o `DuelInput`
a partir de um `BattleState` observado. É função pura e não envia nada ao servidor.

- Nossos golpes vêm do pedido de decisão, não do estado.
- O adversário é modelado só com os golpes já observados, peso 1. Golpes não
  revelados são ignorados, então a busca é **otimista** sobre a resposta do
  adversário até existir o modelo de conjuntos (Fase 4). Isso está registrado em
  `assumptions`.
- Item só entra quando revelado. EV de Speed nosso desconhecido vira faixa 0–252.
- Estado sem Pokémon ativo lança `StateNotReadyError`; não há valor inventado.

Testes: `packages/strategic-search/test/from-state.test.ts` (6 testes, log de
protocolo mínimo inline).

### Problema de ambiente encontrado nesta etapa

Dois testes da Foundation dependem de `fixtures/live-local/battle-gen9randombattle-2.log`
(`packages/battle-state/test/live-log.test.ts` e `apps/live-coach/test/view.test.tsx`).
Esse arquivo é ignorado pelo `.gitignore` (`*.log`) e **não está no workspace atual**.
Não é possível regenerá-lo com `fixtures:regenerate`: ele veio de uma partida real no
servidor local com um harness de `/choose`, cujo diretório em `/tmp` também não existe mais.
Essas duas suítes estão **falhando por falta de arquivo**, não por defeito de código.
Não foram alteradas para passar. Correção pendente: regravar o log com o servidor local
(`pokemon-showdown@0.11.11`) e um harness, ou versionar o log.

## Situação posterior

- A **3b** (multi-turno, trocas, atualização de crença e modelo de conjuntos) **não foi iniciada**.
- A ponte estado → busca (`duelFromState`) e a Speed exata do pedido foram adicionadas
  em seguida; ver `docs/phase-4.md`.
