---
titulo: Mandar lembrete de parcela pelo WhatsApp
resumo: Avise o cliente antes do vencimento e cobre o atraso sem precisar escrever um por um.
grupo: Carteira de parcelas
ordem: 380
busca: cobrança automática, aviso de vencimento, mensagem de cobrança, régua de cobrança, WhatsApp
---

O sistema manda uma mensagem ao cliente nos dias que você escolher, antes e depois do vencimento.

> **Quem pode:** gestores e pessoas com a permissão **Gerir o Financeiro**. A empresa precisa ter um WhatsApp conectado.

## Ligar o lembrete

1. No **Financeiro**, clique na aba **Cadastros** e desça até **Lembrete pelo WhatsApp**.
2. Marque **Mandar lembrete das parcelas do cliente**.
3. Marque os dias: antes, no dia ou depois do vencimento.
4. Se usa o WhatsApp oficial, clique em **Carregar modelos aprovados** e escolha um em **Modelo aprovado (WhatsApp oficial)**. Sem ele, escreva a mensagem em **Texto**.
5. Clique em **Salvar**.

![Ajuste do lembrete, com os dias marcados e o texto da mensagem](/images/manual/financeiro/mandar-lembrete-de-parcela-1.webp)

## Escrever o texto

Estes códigos são trocados pelos dados de cada cliente:

- **{{1}}**: nome do cliente.
- **{{2}}**: valor do dia, já com correção e atraso.
- **{{3}}**: vencimento.
- **{{4}}**: empreendimento e unidade.

> **Atenção:** no WhatsApp oficial, o nome e o texto precisam ser os do modelo aprovado.

## Quando e para quem vai

Os envios acontecem de hora em hora, das 9h às 17h. O cliente recebe se a carteira está ativa, tem telefone e está com **Mandar lembrete de parcela pelo WhatsApp** marcado em **Editar dados**. Cada parcela recebe um aviso por dia escolhido, sem repetir.

A etiqueta **sem lembrete**, na lista de carteiras, mostra quem não vai receber.

## Conferir se foi enviado

Na ficha da carteira, a coluna **Situação** mostra o último lembrete da parcela. **D-3** é três dias antes, **D0** é no dia e **D+7** é sete dias depois.

![Ficha com o aviso de lembrete enviado embaixo da situação](/images/manual/financeiro/mandar-lembrete-de-parcela-2.webp)

## Dúvidas comuns

**Apareceu "falhou".** Confira o número em **Editar dados** e se o WhatsApp da empresa está conectado.

**Um cliente pediu para não receber.** Abra a carteira dele, clique em **Editar dados** e desmarque o lembrete.

**O cliente já pagou e recebeu a cobrança.** O lembrete vai para parcelas em aberto no sistema. Registre os pagamentos no dia.

## Veja também

- [Acompanhar a carteira de parcelas](/manual/financeiro/acompanhar-a-carteira)
- [Receber a parcela de um cliente](/manual/financeiro/receber-parcela)
- [Integrações](/manual/integracoes)
