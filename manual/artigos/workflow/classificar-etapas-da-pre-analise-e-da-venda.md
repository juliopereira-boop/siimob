---
titulo: Classificar etapas da Pré-análise e da Venda
resumo: Marque onde o processo começa, onde é aprovado e onde vira repasse.
grupo: Selos e prazos
ordem: 65
busca: selo, fim positivo, fim negativo, vendido, aprovado, contrato assinado, situação final, classificação
---

O nome da etapa é livre. Quem diz ao sistema o que ela significa é o selo. É ele que libera a venda e cria o repasse.

> **Quem pode:** o gestor.

## Classificar uma etapa

1. No Editor de Workflow, clique em **Pré-análise** ou **Venda** e em **Editar** na etapa.
2. Escolha a **Classificação** (1), que resume a situação.
3. Escolha o **Selo da etapa** (2), que define o papel no fluxo.
4. Clique em **Salvar** (3).

![Etapa Aprovada com a classificação (1), o selo (2) e Salvar (3)](/images/manual/workflow/classificar-etapas-da-pre-analise-e-da-venda-1.webp)

> **Atenção:** cada selo fica em uma etapa só. Ao colocar em outra, a anterior perde o selo.

## Selos da Pré-análise

- **Início:** onde a pré-análise nova entra.
- **Fim positivo:** aprovação. Libera a criação da venda.
- **Fim negativo:** encerra sem venda.

## Selos da Venda

- **Início:** onde a venda nova entra.
- **Vendido:** conclui a venda e cria o processo no Repasse.
- **Fim negativo:** encerra sem negócio.

![Etapa Contrato assinado da Venda, com a classificação (1) e o selo Vendido (2)](/images/manual/workflow/classificar-etapas-da-pre-analise-e-da-venda-2.webp)

> **Atenção:** todo negócio que entrar na etapa com o selo **Vendido** cria um repasse na hora. Se for preciso ter contrato, marque **Exigir contrato assinado** na [transição](/manual/workflow/configurar-uma-transicao) que chega nela.

## Dúvidas comuns

**A pré-análise está aprovada e não vira venda.** Confira se a etapa tem o selo **Fim positivo** e se há decisão de crédito aprovada.

**Posso ter duas etapas de encerramento, como Reprovada e Cancelada?** Sim. Só uma recebe o selo **Fim negativo**. Na outra, use a **Classificação**.

**O que acontece se nenhuma etapa tiver o selo Vendido?** A venda não cria o repasse sozinha, a menos que uma transição tenha essa ação no automático.

## Veja também

- [Levar o cliente aprovado para a venda](/manual/pre-analise/levar-para-a-venda)
- [Concluir a venda e enviar ao repasse](/manual/venda/concluir-e-enviar-ao-repasse)
- [Reservar a partir da pré-análise](/manual/disposicao/reservar-pela-pre-analise)
