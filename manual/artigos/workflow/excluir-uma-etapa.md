---
titulo: Excluir uma etapa
resumo: Tire do desenho uma etapa que não é mais usada e entenda quando não dá.
grupo: Etapas
ordem: 30
busca: apagar etapa, remover coluna, não foi possível excluir, processos parados
---

Só é possível excluir uma etapa que nunca recebeu processo. Assim, o histórico dos clientes não perde pedaços.

> **Quem pode:** o gestor.

## Passo a passo

1. No Editor de Workflow, clique em **Editar** na etapa.
2. Clique em **Excluir** e confirme.

Se a etapa estiver livre, ela sai do desenho junto com as ligações.

![Desenho sem a etapa e a mensagem Etapa excluída](/images/manual/workflow/excluir-uma-etapa-2.webp)

## Quando o sistema recusa

Se algum processo está ou já passou pela etapa, o botão **Excluir** (1) mostra um aviso (2) e nada muda.

![Botão Excluir (1) e o aviso de que há processos na etapa (2)](/images/manual/workflow/excluir-uma-etapa-1.webp)

Mover os processos para outra etapa não resolve, porque o histórico deles ainda usa a antiga.

## O que fazer no lugar

- **Mude o nome:** transforme a etapa em outra que você precisa.
- **Leve para o fim:** aumente a **Posição na ordem** para ela virar a última coluna.
- **Tire os caminhos:** remova as ligações que chegam nela. No Repasse, ligue também [a trava](/manual/workflow/travar-ou-liberar-o-fluxo).

> **Atenção:** a janela de confirmação diz que os cartões ficarão sem etapa. Isso não acontece: com processos ou histórico, a exclusão é recusada.

## Dúvidas comuns

**Não consigo excluir nenhuma etapa da Pré-análise.** Na Pré-análise, a exclusão é sempre recusada, mesmo com a etapa vazia. Mude o nome ou leve para o fim.

**Excluí por engano.** Não há como desfazer. Crie a etapa de novo e refaça as ligações.

## Veja também

- [Criar e editar uma etapa](/manual/workflow/criar-e-editar-etapa)
- [Ligar uma etapa à outra](/manual/workflow/ligar-etapas)
