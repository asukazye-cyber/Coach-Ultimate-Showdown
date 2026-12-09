# Fase 2 — Battle Intelligence

Escopo desta fase: motores determinísticos de dano e de velocidade, com
incerteza explícita. Busca multi-turno, Expectimax, MCTS e modelo de sets
ficam para as Fases 3 e 4. Nenhuma recomendação de jogada é enviada ao servidor.

## Critérios objetivos de conclusão

1. **Dano**: o `DamageEngine` reproduz a faixa de dano do `@smogon/calc@0.12.0`
   para um conjunto de casos fixos, e um cálculo manual independente (fórmula
   publicada da 3ª geração em diante) concorda com ele em pelo menos um caso.
2. **Velocidade**: a fórmula de status bate com o `@smogon/calc` em todos os casos
   de referência, para naturezas e EVs variados.
3. **Incerteza**: quando EV, natureza ou item de um adversário são desconhecidos,
   o motor devolve **faixas** (mínimo e máximo) e lista as suposições usadas.
   Nunca devolve um valor pontual apresentado como revelado.
4. **Ordem de velocidade**: o motor responde `a`, `b`, `empate` ou `indeterminado`
   a partir das faixas, sem assumir o resultado mais favorável.
5. **Propriedades**: STAB aumenta o dano; efetividade reduz ou zera; crítico aumenta;
   queimadura reduz o dano físico; geração inválida ou espécie desconhecida lança erro.
6. **Testes automatizados** passando, e typecheck sem erros.

Limitações assumidas: gerações 1 e 2 não são suportadas por este motor de
velocidade (mecânica de DVs diferente). O dano usa `@smogon/calc`, então sua
correção depende da biblioteca, que é verificada pelos casos acima.

## Status (2026-12-09)

| # | Critério | Situação | Evidência |
|---|---|---|---|
| 1 | Dano reproduz `@smogon/calc` e cálculo manual | **Cumprido** | `damage-engine/test/damage.test.ts`: 271–319 pela fórmula publicada, igual ao `calculate` |
| 2 | Velocidade bate com `@smogon/calc` | **Cumprido** | `speed-engine/test/speed.test.ts`: 6 casos (espécie, natureza, EV, nível) |
| 3 | Incerteza devolve faixas e lista suposições | **Cumprido** | EV, natureza e item hipotético ampliam a faixa (damage); EV, natureza e modificador possível ampliam a faixa (speed) |
| 4 | Ordem de velocidade sem assumir o favorável | **Cumprido** | `moveFirst`: `a`, `b`, `empate` ou `indeterminado` conforme as faixas |
| 5 | Propriedades e entradas inválidas | **Cumprido** | STAB, imunidade, resistência, crítico, queimadura, clima; espécie/golpe/geração inválidos lançam erro |
| 6 | Testes passando e typecheck limpo | **Cumprido** | 182 testes com servidor local ativo (incluindo a batalha ao vivo da Fase 1); typecheck sem erros |

### Desempenho medido

- Com tudo conhecido: ~0,13 ms por chamada de dano.
- Pior caso (EV, natureza e item ocultos para os dois lados): ~29 ms por chamada.
  Isso é aceitável para análise, mas **não** para busca em árvore (Fase 3).
  A Fase 3 deverá usar cache e restringir hipóteses antes de simular.

### Limitações desta fase (declaradas)

- **Gerações 1 e 2 não suportadas no motor de velocidade.** O motor de dano aceita
  1–9 via `@smogon/calc`, mas os testes cobrem a geração 9.
- **Habilidades não são enumeradas na incerteza.** Uma habilidade desconhecida com
  efeito em velocidade ou dano (ex.: Swift Swim, Huge Power) não gera faixa. Isso
  precisa ser tratado na Fase 4 (modelo de sets).
- **Itens desconhecidos sem hipótese explícita** são assumidos como nenhum. Só
  entram na faixa os itens que o chamador marca como hipótese. Enumerar todo o
  conjunto de itens é trabalho da Fase 4.
- **Somente singles.** Alvos múltiplos existem como flag, mas não são validados.
- **Velocidade ignora condições de campo** (Trick Room, Tailwind). Isso fica para
  a avaliação de condições de vitória.
- **Golpes críticos** são um flag, não uma probabilidade. Probabilidade de crítico
  entra com o modelo de incerteza probabilística.

## Próximo passo

Fase 3 (Strategic Search) exige estes critérios cumpridos e um custo de avaliação
de dano que caiba no orçamento de busca. A otimização de desempenho entra antes
da busca.
