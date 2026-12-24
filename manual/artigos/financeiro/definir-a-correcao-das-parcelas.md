---
titulo: Definir a correção das parcelas
resumo: Escolha o índice antes e depois das chaves, os juros, a multa e a mora de cada empreendimento.
grupo: Carteira de parcelas
ordem: 340
busca: INCC, IGP-M, IPCA, INPC, índice, reajuste, multa, juros de mora, data das chaves, defasagem
---

A correção diz como o valor da parcela cresce com o tempo. Configure por empreendimento, antes das vendas, para cada carteira já nascer certa.

> **Quem pode:** gestores e pessoas com a permissão **Gerir o Financeiro**.

## Configurar um empreendimento

1. No **Financeiro**, clique na aba **Cadastros** e desça até **Correção por empreendimento**.
2. Na linha do empreendimento, clique em **Configurar**. Se já tem ajuste, o botão é **Editar**.

![Lista de empreendimentos com a correção de cada um](/images/manual/financeiro/definir-a-correcao-das-parcelas-1.webp)

3. Preencha:
   - **Data das chaves**: o dia em que o índice troca.
   - **Índice até as chaves** e **Índice depois das chaves**: **INCC-DI**, **INCC-M**, **IGP-M**, **IPCA**, **INPC** ou **Sem correção**.
   - **Juros depois das chaves (% a.m.)**: somam ao índice, de forma composta.
   - **Defasagem do índice (meses)**: quantos meses antes usar. Com 1, a parcela de maio usa o índice até abril.
   - **Multa no atraso (%)** e **Juros de mora (% a.m.)**.
   - **Índice negativo conta como zero**: marcado, a parcela não diminui quando o índice cai.
4. Clique em **Salvar**.

![Janela de correção do empreendimento preenchida](/images/manual/financeiro/definir-a-correcao-das-parcelas-2.webp)

Sem configuração valem INCC-DI até as chaves, IGP-M depois, 1 mês de defasagem, multa de 2% e juros de 1% ao mês.

> **Atenção:** use o que está escrito no contrato com o cliente. A mudança vale para as próximas carteiras. As que já existem mudam uma a uma, em **Editar dados**.

## Como o atraso é calculado

Sobre o valor corrigido entram a multa, uma vez só, e os juros de mora por dia de atraso. Por exemplo, com 1% ao mês, 15 dias de atraso dão 0,5%.

## Dúvidas comuns

**Preciso digitar os índices todo mês?** Não há tela para isso no Financeiro. O sistema usa os índices que já tem.

**Mudei a data das chaves e as parcelas mudaram.** A data define qual índice vale em cada mês. As parcelas já pagas não mudam.

## Veja também

- [Editar ou distratar uma carteira](/manual/financeiro/editar-ou-distratar-carteira)
- [Acompanhar a carteira de parcelas](/manual/financeiro/acompanhar-a-carteira)
- [Receber a parcela de um cliente](/manual/financeiro/receber-parcela)
