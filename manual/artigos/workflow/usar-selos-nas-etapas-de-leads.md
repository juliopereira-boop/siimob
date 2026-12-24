---
titulo: Usar selos nas etapas de Leads
resumo: Diga ao sistema qual etapa agenda visita, gera pré-análise, ganha ou perde o lead.
grupo: Selos e prazos
ordem: 60
busca: selo, agendamento, ganho, perdido, em atendimento, iniciar pré-análise, automação do funil
---

O selo dá uma função à etapa, qualquer que seja o nome dela. É por ele que o sistema sabe quando pedir a data da visita ou o motivo da perda.

> **Quem pode:** o gestor.

![Funil de Leads com os selos em cinco etapas](/images/manual/workflow/usar-selos-nas-etapas-de-leads-1.webp)

## Colocar um selo

1. No Editor de Workflow, clique em **Leads**.
2. Clique em **Editar** na etapa. O selo atual aparece nela (1).
3. Em **Selo da etapa** (2), escolha a função. O texto abaixo explica o efeito.
4. Clique em **Salvar**.

![Selo na etapa (1) e o campo Selo da etapa (2)](/images/manual/workflow/usar-selos-nas-etapas-de-leads-2.webp)

> **Atenção:** cada selo existe em uma etapa só por funil. Se você colocar em outra, a etapa anterior perde o selo.

## O que cada selo faz

- **Sem selo:** o lead passa sem nenhuma ação automática.
- **Agendamento de visita:** ao mover o lead para cá, abre o agendamento da visita.
- **Iniciar pré-análise:** só nesta etapa o lead vira pré-análise. Sem este selo no funil, vira de qualquer etapa.
- **Em atendimento:** recebe o lead qualificado na Central de atendimento, já com corretor. Sem este selo, a Central cria uma etapa para isso.
- **Ganho:** conta o lead como ganho no dashboard.
- **Perdido:** pede o motivo da perda.

## Dúvidas comuns

**O corretor moveu o lead e a agenda não abriu.** Confira se a etapa tem o selo **Agendamento de visita**.

**Os motivos de perda vêm de onde?** Da lista em [Motivos de perda](/manual/configuracoes/cadastrar-motivos-de-perda).

## Veja também

- [Agendar uma visita](/manual/leads/agendar-uma-visita)
- [Enviar para a pré-análise](/manual/leads/enviar-para-a-pre-analise)
- [Marcar um lead como ganho ou perdido](/manual/leads/marcar-ganho-ou-perdido)
- [Qualificar e distribuir sozinha com a ELIA](/manual/atendimento/qualificar-e-distribuir-sozinha)
