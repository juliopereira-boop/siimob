---
titulo: Simular o fluxo da ELIA
resumo: Teste as respostas e o caminho do lead sem mandar mensagem para ninguém.
grupo: ELIA
ordem: 220
busca: testar, teste, simulação, experimentar, conferir resposta
---
A simulação passa uma mensagem de exemplo pelo fluxo e mostra o que a ELIA faria. Nada é enviado.

> **Quem pode:** o gestor.

## Simular uma mensagem

1. No **Editor de fluxos**, desça até a simulação.
2. Escreva a mensagem do cliente (1).
3. Clique em **Simular** (2).
4. Leia o resultado (3).

![Mensagem de teste (1), o botão Simular (2) e o resultado (3)](/images/manual/atendimento/simular-o-fluxo-1.webp)

No exemplo, faltavam dados. Por isso o lead não foi distribuído.

## Simular um lead completo

1. Abra **Dados de qualificação para a simulação** e preencha valores fictícios (1).
2. Clique em **Simular** de novo.
3. Confira no resultado (2) se ele chegaria à roleta.

![Dados fictícios (1) e a distribuição simulada (2)](/images/manual/atendimento/simular-o-fluxo-2.webp)

A roleta não anda na simulação e nenhum corretor recebe o lead.

> **Dica:** teste também mensagens difíceis: só um oi, um pedido de desconto, uma reclamação e alguém querendo falar com uma pessoa.

## Dúvidas comuns

**A simulação falhou.** Confira se a empresa já fez a [conexão com a OpenAI](/manual/integracoes/conectar-a-openai) e se todas as etapas estão ligadas.

**Existe limite?** Quem não usa a própria conta da OpenAI tem um limite de simulações por dia. A tela avisa quando ele acaba.

**Onde vejo o que ela fez com leads de verdade?** Em **Execuções recentes**, na mesma tela, e na conversa, na Central.

## Veja também

- [Montar o fluxo da ELIA](/manual/atendimento/montar-o-fluxo-da-elia)
- [Ligar a ELIA](/manual/atendimento/ligar-a-elia)
