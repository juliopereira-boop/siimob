---
titulo: Qualificar e distribuir sozinha com a ELIA
resumo: Escolha os dados obrigatórios e deixe a ELIA mandar o lead pronto para a roleta.
grupo: ELIA
ordem: 210
busca: qualificação automática, distribuição automática, roleta, dados obrigatórios, sem gestor
---
Com esta etapa, a ELIA pergunta o que falta e, quando tem tudo, entrega o lead ao próximo corretor da roleta, sem esperar o gestor.

> **Quem pode:** o gestor.

## Antes de começar

A [roleta](/manual/atendimento/configurar-a-roleta) precisa ter pelo menos um corretor ativo e o funil precisa ter uma etapa com o selo **Em atendimento**. O selo é escolhido no [Workflow](/manual/workflow/usar-selos-nas-etapas-de-leads).

## Montar

1. No **Editor de fluxos**, adicione a etapa **Verificar qualificação** e clique nela.
2. Em **Dados obrigatórios para avançar** (1), marque o que o corretor precisa receber.
3. Em **Quando todos estiverem preenchidos** (2), deixe **Enviar para a fila de distribuição (roleta)**.
4. Em **Quando faltar algum dado** (3), deixe **Continuar com a ELIA até qualificar**.
5. Clique em **Salvar configuração**.

![Dados obrigatórios (1), o que fazer com tudo preenchido (2) e quando faltar algo (3)](/images/manual/atendimento/qualificar-e-distribuir-sozinha-1.webp)

O fluxo pronto fica assim:

![Fluxo com a verificação antes da distribuição](/images/manual/atendimento/qualificar-e-distribuir-sozinha-2.webp)

## O que acontece com o lead

- A ELIA grava os dados no painel da conversa.
- O corretor da vez recebe a conversa inteira.
- Ela para de responder aquele lead.
- Se a empresa cobra prazo, o relógio do corretor começa.

> **Dica:** peça poucos dados. Nome, cidade, renda e tipo de imóvel já dão um bom começo ao corretor. Com muitas perguntas, o cliente desiste no meio.

## Dúvidas comuns

**O lead não foi distribuído.** Veja se faltou algum dado obrigatório no painel da conversa e se há corretor ativo na roleta.

**Quero conferir antes de distribuir.** Troque a distribuição por **Encaminhar para humano** e deixe **Fila da Central** como responsável.

## Veja também

- [Configurar a roleta de distribuição](/manual/atendimento/configurar-a-roleta)
- [Cobrar prazo do primeiro contato](/manual/atendimento/cobrar-prazo-do-primeiro-contato)
- [Simular o fluxo da ELIA](/manual/atendimento/simular-o-fluxo)
