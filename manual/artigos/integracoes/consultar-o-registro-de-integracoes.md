---
titulo: Consultar o registro de integrações
resumo: Descubra por que um processo não passou de um módulo para o outro.
grupo: Contratos e registro
ordem: 330
busca: bloqueado, erro, pré-análise não virou venda, repasse não foi criado, histórico, passagem entre módulos
---

Quando uma etapa manda o processo de um módulo para outro, o resultado fica anotado aqui. É o lugar para descobrir por que uma pré-análise aprovada não virou venda.

> **Quem pode:** só o gestor, em empresas com Pré-análise ou Venda.

## Passo a passo

1. Abra **Configurações** e, em **Ferramentas e suporte**, clique em **Registro de integrações**.

![Cartão Registro de integrações em Ferramentas e suporte](/images/manual/integracoes/consultar-o-registro-de-integracoes-1.webp)

2. Procure a linha pela data e leia **Status** e **Motivo**.

![Registro de integrações com uma passagem bloqueada e o motivo](/images/manual/integracoes/consultar-o-registro-de-integracoes-2.webp)

3. Se estiver **BLOQUEADO**, resolva o que o motivo diz e mova o processo de novo.

## Ler as colunas

- **De** e **Para:** o módulo de onde saiu e para onde ia. COMERCIAL é o módulo Venda.
- **Status:** **OK** passou, **BLOQUEADO** faltou alguma condição, **ERRO** falhou, **PENDENTE** ainda não terminou.
- **Tipo ENABLE_COMMERCIAL:** a pré-análise aprovada abre a venda.
- **Tipo RESERVA_VENDA:** a reserva da unidade abre a venda.
- **Tipo CREATE_REPASS:** a venda concluída cria o repasse.

## Dúvidas comuns

**Posso apagar ou mudar uma linha?** Não. A tela é só para consulta e mostra as 100 mais recentes.

**Aparece "não há decisão de crédito aprovada e válida".** Registre a decisão na pré-análise, ou renove a que venceu, e mova de novo.

**Os leads da Meta aparecem aqui?** Não. Eles ficam na configuração da Meta, em **Últimos leads recebidos**.

## Veja também

- [Acompanhar os leads da Meta](/manual/integracoes/acompanhar-os-leads-da-meta)
- [Registrar a decisão de crédito](/manual/pre-analise/registrar-decisao-de-credito)
- [Concluir a venda e enviar ao Repasse](/manual/venda/concluir-e-enviar-ao-repasse)
