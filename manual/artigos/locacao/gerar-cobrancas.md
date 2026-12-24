---
titulo: Gerar as cobranças do mês
resumo: Crie de uma vez as cobranças de todos os contratos ativos.
grupo: Dinheiro
ordem: 110
busca: aluguel do mês, competência, boleto, fatura, mensalidade
---

Uma vez por mês, gere as cobranças. O sistema soma o aluguel e os encargos de cada contrato e define o vencimento.

> **Quem pode:** o gestor, com o módulo **Locação** contratado.

## Gerar

1. Clique em **Locação** e depois em **Cobranças**.
2. Em **Competência**, escolha o mês (1).
3. Clique em **Gerar cobranças de**, com o mês no próprio botão (2).

![Campo Competência (1) e botão Gerar cobranças (2)](/images/manual/locacao/gerar-cobrancas-1.webp)

A mensagem diz quantas foram geradas. Cada linha mostra a composição do valor.

![Cobranças de janeiro geradas para os contratos ativos](/images/manual/locacao/gerar-cobrancas-2.webp)

> **Atenção:** a cobrança é um controle interno. O SIIMOB não emite boleto e não avisa o inquilino. Envie o boleto ou a chave PIX pelo seu canal de sempre.

## O que entra e o que fica de fora

- Entram os contratos **Ativos** que cobrem aquele mês.
- Contrato que já tem cobrança no mês é pulado. Pode clicar de novo sem medo de duplicar.
- Rascunho, contrato encerrado e contrato que ainda não começou não entram.

## Gerar de um contrato só

Abra a ficha em **Contratos**, **Abrir**, e clique em **Gerar cobrança**. O mês vem do campo **Competência das ações** da tela **Contratos**.

## Filtrar

Em **Situação**, veja só **Em aberto**, **Atrasadas**, **Pagas** ou **Canceladas**. O resumo acima da tabela mostra o previsto e o recebido.

## Dúvidas comuns

**Um contrato ativo não gerou.** Confira a vigência na ficha. Se o prazo terminou, renove o contrato e gere de novo.

**O contrato começou no meio do mês.** A cobrança sai com o aluguel cheio. Para cobrar menos, use **Desconto** na hora da baixa.

**Reajustei e a cobrança ficou com o valor antigo.** O reajuste vale para as próximas. Cancele a cobrança em aberto e gere outra vez.

## Veja também

- [Dar baixa no pagamento do aluguel](/manual/locacao/registrar-pagamento)
- [Estornar uma baixa ou cancelar uma cobrança](/manual/locacao/estornar-ou-cancelar)
