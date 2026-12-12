# Conjuntos de Random Battle (gen 9)

- `gen9-sets.json`: cópia de `dist/data/random-battles/gen9/sets.json` do pacote
  `pokemon-showdown@0.11.11` (MIT, ver `LICENSE-pokemon-showdown.txt`).
- Cada espécie tem `level` e uma lista de **papéis** (`role`), cada um com um pool de
  golpes (`movepool`). O servidor sorteia 4 golpes do pool; aqui o pool inteiro é usado
  como conjunto de possibilidades (mais conservador: considera mais respostas).
- **É um snapshot** de uma versão do servidor. Não reflete mudanças posteriores do
  formato. Para atualizar, copie de outra versão e registre aqui.
- Não contém EVs nem itens: a faixa de Speed e de dano continua aberta.
