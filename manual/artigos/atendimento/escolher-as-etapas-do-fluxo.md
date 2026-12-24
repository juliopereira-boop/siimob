---
titulo: Escolher caminhos pelo que o cliente escreve
resumo: Faça a ELIA seguir passos diferentes para quem quer comprar, alugar ou falar com alguém.
grupo: ELIA
ordem: 200
busca: condição, se contém, palavra-chave, caminhos, menu, desviar conversa
---
Nem toda mensagem pede a mesma resposta. Com a etapa **Escolher entre vários caminhos**, a ELIA procura palavras no texto do cliente e segue o caminho certo.

> **Quem pode:** o gestor.

## Criar os caminhos

1. No **Editor de fluxos**, adicione a etapa **Escolher entre vários caminhos** e clique nela.
2. Em **Se a mensagem contém** (1), escreva a palavra. Por exemplo, aluguel.
3. Em **Seguir para** (2), escolha a etapa desse caminho.
4. Clique em **Adicionar caminho** (3) para a próxima palavra. Cabem até 20.
5. Em **Próxima etapa** (4), escolha para onde vai quem não usou nenhuma das palavras.
6. Clique em **Salvar configuração**.

![Palavra procurada (1), destino (2), novo caminho (3) e a próxima etapa (4)](/images/manual/atendimento/escolher-as-etapas-do-fluxo-1.webp)

> **Dica:** se só existem duas opções, use **Se o texto contém**. Ela tem um caminho para quando a palavra aparece e outro para quando não aparece.

## Exemplos de caminhos

- aluguel: encaminhar para humano.
- atendente: encaminhar para humano.
- preço: responder com a faixa de valores.

## Dúvidas comuns

**O cliente escreve de vários jeitos.** Crie um caminho para cada palavra e aponte todos para a mesma etapa.

**Como testo?** Use **Simular** com frases diferentes e veja por qual caminho cada uma passou.

## Veja também

- [Montar o fluxo da ELIA](/manual/atendimento/montar-o-fluxo-da-elia)
- [Simular o fluxo da ELIA](/manual/atendimento/simular-o-fluxo)
