---
titulo: Ligar uma etapa à outra
resumo: Desenhe os caminhos por onde o processo pode andar.
grupo: Caminhos
ordem: 40
busca: seta, conexão, ligação, transição, caminho permitido, conectar, voltar etapa
---

A ligação diz de qual etapa para qual o processo pode ir. Ela tem sentido: ligar Análise a Aprovada não permite voltar.

> **Quem pode:** o gestor.

## Criar uma ligação

1. Clique no ponto do lado **direito** da etapa de saída (1).
2. Clique no ponto do lado **esquerdo** da etapa de chegada (2). Um aviso no alto (3) lembra o que fazer.

![Ponto de saída (1), ponto de chegada (2) e o aviso (3)](/images/manual/workflow/ligar-etapas-1.webp)

A linha aparece e já está gravada.

![Ligação nova entre Vistoria e Contrato assinado](/images/manual/workflow/ligar-etapas-2.webp)

Para desistir no meio, aperte a tecla **ESC**. Para permitir a volta, faça outra ligação no sentido contrário.

## Remover uma ligação

- **Leads, Repasse e Registro:** clique na linha e confirme em **Remover esta conexão?**
- **Venda:** clique na linha e, no painel, clique em **Remover**.

> **Atenção:** na **Pré-análise**, o sistema não remove ligações. Confira o destino antes de ligar.

## O que a ligação faz em cada módulo

- **Pré-análise e Venda:** o processo só anda pelas ligações. Sem uma ligação, o cartão não vai.
- **Repasse:** o botão **Mover** mostra as etapas ligadas. Arrastar para outra coluna só é barrado com [a trava](/manual/workflow/travar-ou-liberar-o-fluxo) ligada.
- **Leads:** sem a trava, a ligação é só uma referência. Com [a trava](/manual/workflow/travar-ou-liberar-o-fluxo) ligada, o lead só vai para as etapas ligadas, no quadro e na ficha.
- **Registro:** a ligação é só um desenho de referência. Ela não impede nenhum movimento.

## Dúvidas comuns

**Uma pré-análise vai para Reprovada ou Cancelada e não vejo a linha.** Esses caminhos valem a partir de qualquer etapa e não são desenhados.

## Veja também

- [Configurar uma transição](/manual/workflow/configurar-uma-transicao)
- [Mover uma pré-análise de etapa](/manual/pre-analise/mover-de-etapa)
- [Mover o processo de etapa](/manual/repasse/mover-de-etapa)
