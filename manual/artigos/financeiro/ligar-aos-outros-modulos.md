---
titulo: Ligar o Financeiro aos outros módulos
resumo: Diga em que etapa o contrato está assinado, em que etapa o registro termina e o prazo para receber.
grupo: Começar
ordem: 20
busca: configurar financeiro, etapa do repasse, contrato assinado, serviço concluído, prazo da comissão, conta padrão, integração entre módulos
---

As vendas e os serviços dos outros módulos viram negócios no Financeiro sem digitar de novo. Faça este ajuste uma vez, antes de usar as comissões.

> **Quem pode:** gestores e pessoas com a permissão **Gerir o Financeiro**.

## Escolher as etapas e o prazo

1. No **Financeiro**, clique na aba **Cadastros**.
2. No bloco **Ligação com os outros módulos**, preencha:
   - **Etapa do Repasse que marca "contrato assinado"**: libera as comissões com a regra "Na assinatura".
   - **Etapa do Registro que marca "serviço concluído"**: gera o negócio do serviço de registro.
   - **Prazo para receber a comissão (dias)**: de 0 a 365. Define o vencimento da conta a receber, contado da data do negócio.
   - **Conta padrão das baixas**: a conta que já vem escolhida quando você recebe ou paga.
3. Clique em **Salvar**.

![Bloco Ligação com os outros módulos, com as etapas, o prazo e a conta padrão](/images/manual/financeiro/ligar-aos-outros-modulos-1.webp)

## Quando cada módulo gera um negócio

- **Leads**: quando o lead entra na etapa com o selo **Ganho**. Só vale para empresas que não têm o módulo **Venda**.
- **Venda**: quando a venda chega em **Vendido**.
- **Repasse**: quando o processo chega na etapa escolhida. Se ele já está ligado a uma venda, não cria outro negócio: libera as comissões da venda.
- **Registro**: quando o processo chega na etapa escolhida.

Se a venda sai de **Vendido**, ou o lead sai de **Ganho**, o negócio é cancelado. As comissões e as contas em aberto também são canceladas. O que já foi pago continua registrado.

> **Atenção:** a mudança vale daqui para a frente. Um processo que já passou pela etapa não gera negócio só porque você salvou o ajuste.

## Dúvidas comuns

**A venda virou Vendido e o negócio apareceu sem comissão.** Faltam regras de comissão, ou a venda está sem corretor. Crie as regras e use **Recalcular comissões** na ficha do negócio.

**Preciso preencher tudo?** Não. Deixe em branco a etapa do módulo que a sua empresa não usa.

## Veja também

- [Criar uma regra de comissão](/manual/financeiro/criar-regra-de-comissao)
- [Acompanhar os negócios](/manual/financeiro/acompanhar-negocios)
- [Venda](/manual/venda)
- [Repasse](/manual/repasse)
