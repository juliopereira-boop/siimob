---
titulo: Distribuir pré-análises entre os analistas
resumo: Ligue o Ciclo de Distribuição para o sistema escolher o analista de cada pré-análise nova.
grupo: Regras e documentos
ordem: 85
busca: ciclo de distribuição, rodízio, fila de analistas, desempenho, dividir pré-análise, roteamento, automático
---

O Ciclo de Distribuição escolhe sozinho a empresa correspondente, o usuário correspondente e o analista de cada pré-análise nova. Use quando mais de uma pessoa analisa crédito e o trabalho precisa ser dividido.

> **Quem pode:** o gestor, em empresas com a Pré-análise.

## Antes de começar

A empresa correspondente, o usuário correspondente e os analistas precisam estar cadastrados, ativos e ligados à mesma empresa. Só aparecem na lista os analistas da empresa escolhida.

## Montar a fila

1. Abra **Configurações** e clique em **Ciclo de Distribuição**.
2. Dê um **Nome da configuração** (1).
3. Escolha o **Critério de distribuição** (2).
4. Escolha a **Empresa correspondente** (3) e o **Usuário correspondente** (4).
5. Marque os analistas que vão receber (5). **Selecionar visíveis** marca todos os que estão na tela.
6. Clique em **Salvar alterações** (6).

![Nome (1), critério (2), empresa (3), usuário (4), analistas (5) e o botão Salvar alterações (6)](/images/manual/configuracoes/distribuir-pre-analises-entre-analistas-1.webp)

## Ligar

Salvar não liga o ciclo. Clique em **Ativar configuração** e confirme. A configuração ganha a marca **Ativa** (1), e a tabela mostra a ordem e quem é o **próximo** (2).

![Configuração ativa (1) e o próximo analista da fila (2)](/images/manual/configuracoes/distribuir-pre-analises-entre-analistas-2.webp)

Só uma configuração fica ativa por vez. Ativar outra desliga a anterior.

## Desligar

Abra a configuração ativa, clique em **Desativar** e confirme. As próximas pré-análises deixam de ser distribuídas sozinhas. As que já têm analista continuam com ele, e a configuração fica salva para você ativar de novo quando quiser.

## O que muda no cadastro

Em **+ Nova Pré-análise**, a empresa, o usuário correspondente e o analista ficam travados. O campo **Analista** (1) avisa que o responsável é definido pelo ciclo, e o nome aparece depois que a pré-análise é criada.

![Campo Analista travado, com o aviso do Ciclo de Distribuição (1)](/images/manual/configuracoes/distribuir-pre-analises-entre-analistas-3.webp)

## Escolher o critério

- **Livre, rodízio igual:** uma pré-análise para cada analista, na ordem da tabela.
- **Desempenho, peso por aprovações:** quem tem mais pré-análises aprovadas recebe mais. A diferença vai até cinco vezes, e ninguém fica sem receber.

A coluna **Recebidas** conta o que o ciclo entregou. A coluna **Aprovadas** conta as pré-análises do analista que estão em etapa com o selo **FIM POSITIVO**.

## Dúvidas comuns

**Um analista saiu de férias.** Clique em **Remover** na linha dele e em **Salvar alterações**. Na volta, marque o nome de novo; ele entra no fim da fila.

**Desativei o cadastro de um analista.** O ciclo pula essa pessoa sozinho.

**As pré-análises que já existiam mudam de analista?** Não. O ciclo só escolhe para as novas.

**A pré-análise não é criada com o ciclo ligado.** Nenhum analista da fila está ativo, ou o usuário correspondente foi desativado. Ajuste a configuração ativa.

## Veja também

- [Cadastrar um analista](/manual/configuracoes/cadastrar-analista)
- [Cadastrar um correspondente](/manual/configuracoes/cadastrar-correspondente)
- [Definir as regras da pré-análise](/manual/configuracoes/definir-regras-da-pre-analise)
