---
titulo: Criar uma regra de comissão
resumo: Defina quem recebe, quanto, sobre qual valor e em que momento a comissão é liberada.
grupo: Comissões
ordem: 120
busca: percentual do corretor, comissão por empreendimento, valor fixo, imposto, prioridade, editar regra, excluir regra
---

A regra diz quanto a empresa ganha em cada negócio e quanto ela paga a cada participante. Crie uma para a empresa e uma para cada papel que recebe comissão.

> **Quem pode:** gestores e pessoas com a permissão **Gerir o Financeiro**.

## Abrir uma regra nova

1. No **Financeiro**, clique na aba **Regras de comissão**.
2. Clique em **+ Nova regra**.

![Lista de regras de comissão, com o botão + Nova regra](/images/manual/financeiro/criar-regra-de-comissao-1.webp)

## Preencher a regra

1. Dê um **Nome** que explique a regra, como "Corretor: 40% da comissão".
2. Em **Quem**, escolha **Empresa (o que ela recebe)** ou o papel que será pago, como **Pagar: Corretor**.
3. Em **Base**, escolha sobre o que calcular: **Valor do negócio**, **Valor financiado** ou **Comissão da empresa**.
4. Em **Cálculo**, escolha **Percentual** ou **Valor fixo** e informe o número.
5. Se houver imposto a tirar antes da conta, preencha **Imposto descontado antes (%)**.
6. Em **Libera**, escolha quando a comissão pode ser paga:
   - **Ao receber**: conforme a empresa recebe a comissão dela.
   - **Na venda**: assim que o negócio é criado.
   - **Na assinatura**: quando o processo do Repasse chega na etapa de contrato assinado.
7. Clique em **Salvar**.

![Janela Nova regra de comissão, preenchida para um empreendimento](/images/manual/financeiro/criar-regra-de-comissao-2.webp)

Na regra da empresa aparece também **Quem paga a empresa**, como a construtora ou o banco. Esse nome vai para a conta a receber.

## Limitar onde a regra vale

No quadro **Vale para (deixe em branco para todos)**, escolha a **Origem**, o **Empreendimento** ou **Só este parceiro**. Uma regra mais específica passa na frente da geral.

> **Atenção:** escreva o nome completo do empreendimento, igual ao do cadastro. Com o nome diferente, a regra não é usada.

## Editar, desligar ou excluir

![Botões Editar e Excluir na linha da regra](/images/manual/financeiro/criar-regra-de-comissao-3.webp)

- Para mudar, clique em **Editar**.
- Para suspender sem perder, abra em **Editar**, desmarque **Ativa** e salve.
- Para apagar, clique em **Excluir** e confirme.

Mudar ou excluir uma regra não altera as comissões já calculadas. Para aplicar a regra nova a um negócio, abra a ficha dele e clique em **Recalcular comissões**.

## Dúvidas comuns

**Criei a regra do corretor e a comissão saiu zero.** Se a base é **Comissão da empresa**, é preciso existir também a regra da empresa.

**Dois corretores na mesma venda recebem quanto?** Cada participante recebe pela regra do papel dele. Os dois recebem o percentual cheio: a regra não divide o valor.

## Veja também

- [Entender o cálculo da comissão](/manual/financeiro/entender-o-calculo)
- [Começar com as regras-modelo de comissão](/manual/financeiro/usar-regras-modelo)
- [Corrigir ou cancelar um negócio](/manual/financeiro/corrigir-ou-cancelar-negocio)
