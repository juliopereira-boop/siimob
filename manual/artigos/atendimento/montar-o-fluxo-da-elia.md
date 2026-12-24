---
titulo: Montar o fluxo da ELIA
resumo: Desenhe os passos que ela segue quando chega uma mensagem.
grupo: ELIA
ordem: 190
busca: editor de fluxos, automação, etapas, passo a passo, conectar etapas, nó
---
O fluxo é o roteiro da ELIA. Ele começa quando chega uma mensagem e segue de etapa em etapa até o fim.

> **Quem pode:** o gestor.

## Adicionar uma etapa

1. Em **Configurar ELIA**, abra **Editor de fluxos**.
2. Escolha o tipo da etapa (1).
3. Clique em **Adicionar etapa** (2). Ela entra no desenho, ao lado das que já existem, como **Mensagem recebida** (3).

![Tipo de etapa (1), o botão Adicionar etapa (2) e o início do fluxo (3)](/images/manual/atendimento/montar-o-fluxo-da-elia-1.webp)

4. Clique na etapa para abrir os campos dela. Preencha **Nome do nó** e, quando houver, **Texto ou instrução**.

![Nova etapa Verificar qualificação no fluxo](/images/manual/atendimento/montar-o-fluxo-da-elia-2.webp)

## Ligar as etapas

1. Clique na etapa de saída.
2. Clique em **Ligar próxima etapa** (1) e, no desenho, clique na etapa de destino. Se preferir, escolha o destino na lista **Próxima etapa** (2) ou arraste o ponto de uma etapa até a outra.
3. Clique em **Salvar configuração**.

![Botão Ligar próxima etapa (1) e a lista Próxima etapa (2)](/images/manual/atendimento/montar-o-fluxo-da-elia-3.webp)

Em **Se o texto contém** e **Verificar qualificação** há dois destinos. **Ligar próxima etapa** define o caminho do sim, e **Ligar caminho alternativo** define o do não.

Para tirar uma etapa, clique nela e em **Excluir nó**.

Todas as etapas precisam estar ligadas e o caminho não pode voltar para trás. O limite é de 30 etapas.

## O que cada etapa faz

- **Mensagem recebida**: o começo do fluxo.
- **Responder com OpenAI**: escreve a resposta usando o perfil e o conhecimento.
- **Enviar WhatsApp**: manda o texto ao cliente.
- **Se o texto contém**: separa em dois caminhos por uma palavra.
- **Escolher entre vários caminhos**: separa em até 20 caminhos.
- **Verificar qualificação**: confere se os dados obrigatórios já foram informados.
- **Distribuir pela roleta**: entrega ao próximo corretor.
- **Aguardar**: espera o tempo que você definir antes de seguir.
- **Encaminhar para humano**: passa a conversa ao responsável do perfil.
- **Criar agendamento**: marca um compromisso no Google Agenda. Só funciona com **Agendamento pela ELIA** marcado no perfil da agente.
- **Encerrar fluxo**: termina ali.

## Preencher o agendamento

Em **Criar agendamento**, escolha o **Horário do compromisso**:

- **Data e hora definidas aqui**: informe **Título do compromisso**, **Início** e **Fim**. Serve para um evento único, como um plantão no stand. Todo cliente que chegar a esta etapa entra no mesmo horário.
- **Horário combinado na conversa**: a etapa anterior escolhe o horário pelo que o cliente disse. Ela precisa ser **Responder com OpenAI**. Copie para o campo **Texto ou instrução** dela a instrução que a tela mostra.

Deixe **Criar link do Google Meet** marcado se o encontro for por vídeo.

> **Atenção:** o horário precisa estar no futuro e o compromisso pode durar até 8 horas. Fora disso, o agendamento não é criado. Teste antes de ativar.

## Usar dados do cliente no texto

Escreva `{{nome}}` para o nome, `{{mensagem}}` para o que ele escreveu e `{{resposta}}` para a resposta criada na etapa anterior.

> **Dica:** comece simples: receber, responder e enviar. Teste e só depois acrescente qualificação e caminhos. **Tela cheia** ajuda a ver fluxos grandes.

## Dúvidas comuns

**Excluí a etapa errada.** Saia da tela sem salvar e abra de novo. O que não foi salvo volta como estava.

**A resposta foi criada, mas o cliente não recebeu.** Falta a etapa **Enviar WhatsApp** com `{{resposta}}` depois de **Responder com OpenAI**.

## Veja também

- [Simular o fluxo da ELIA](/manual/atendimento/simular-o-fluxo)
- [Qualificar e distribuir sozinha com a ELIA](/manual/atendimento/qualificar-e-distribuir-sozinha)
- [Escolher caminhos pelo que o cliente escreve](/manual/atendimento/escolher-as-etapas-do-fluxo)
