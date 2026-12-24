---
titulo: Configurar uma transição
resumo: Exija documentos ou contrato, limite quem move e dispare ações no caminho.
grupo: Caminhos
ordem: 50
busca: regra, requisito, exigir documento aprovado, exigir contrato, habilitar venda, criar repasse, papéis
---

Na Pré-análise e na Venda, cada ligação guarda regras. Você define o que é preciso para passar, quem pode mover e o que acontece depois.

> **Quem pode:** o gestor.

## Abrir a transição

1. No Editor de Workflow, clique em **Pré-análise** ou **Venda**.
2. Clique na linha entre as duas etapas.

![Linha entre Em análise e Pendência](/images/manual/workflow/configurar-uma-transicao-1.webp)

## Definir as regras

Com a linha escolhida (1), o painel mostra o que dá para mudar.

![Linha (1), ação (2), quando (3), requisito (4), papéis (5) e Salvar (6)](/images/manual/workflow/configurar-uma-transicao-2.webp)

1. Em **Ação disparada** (2), escolha o que acontece ao passar.
2. Em **Quando** (3), escolha **o operador confirma** ou **automático, junto com a mudança**.
3. Em **Requisito** (4), marque o que é obrigatório para passar.
4. Em **Papéis que podem mover** (5), escreva quem pode, separado por vírgula. Exemplo: analista, coordenador.
5. Clique em **Salvar** (6).

> **Dica:** deixe os papéis em branco para aceitar qualquer pessoa que tenha a permissão de mover. O gestor nunca é barrado.

## O que cada opção faz

Na **Pré-análise**:

- **Habilitar Venda:** permite abrir a venda. No automático, a venda nasce junto com a mudança. É preciso ter crédito aprovado.
- **Exigir todos os documentos aprovados:** segura o processo enquanto houver documento sem aprovação.

Na **Venda**:

- **Criar cartão no Repasse:** no automático, abre o processo no Repasse.
- **Exigir contrato assinado:** só passa quando há contrato assinado.

![Transição da Venda com a ação (1) e o requisito Exigir contrato assinado (2)](/images/manual/workflow/configurar-uma-transicao-3.webp)

> **Atenção:** se a transição mostra uma ação marcada como **sem efeito**, ela foi escolhida antes e o sistema não a executa. Escolha **nenhuma** e salve para retirá-la. O contrato é enviado e marcado como assinado no dossiê da venda.

## Dúvidas comuns

**Se a ação automática falhar, o processo muda de etapa?** Não. Ou valem as duas coisas, ou nenhuma. O motivo fica no [registro de integrações](/manual/integracoes/consultar-o-registro-de-integracoes).

**Preciso da ação se a etapa já tem o selo Vendido?** Não. Entrar na etapa com o selo **Vendido** sempre cria o repasse.

**Quais papéis posso escrever?** corretor, analista, coordenador, correspondente e despachante.

## Veja também

- [Classificar etapas da Pré-análise e da Venda](/manual/workflow/classificar-etapas-da-pre-analise-e-da-venda)
- [Levar o cliente aprovado para a venda](/manual/pre-analise/levar-para-a-venda)
- [Concluir a venda e enviar ao repasse](/manual/venda/concluir-e-enviar-ao-repasse)
