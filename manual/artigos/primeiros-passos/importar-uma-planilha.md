---
titulo: Importar uma planilha de processos
resumo: Traga para o Repasse a base que hoje está em uma planilha.
grupo: Ferramentas do gestor
ordem: 310
busca: importar base, excel, xlsx, csv, migração, trazer dados, carga inicial
---

Se a empresa controla os processos em planilha, você traz tudo de uma vez. O sistema lê as colunas, mostra o que vai fazer e só grava quando você confirma.

> **Quem pode:** só o gestor.

## Preparar a planilha

Uma linha por processo e a primeira linha com os nomes das colunas. O sistema reconhece data da venda, analista, cidade, construtora, modalidade, corretor, coordenador, cliente, CPF do cliente, empreendimento, unidade, agência e situação. Aceita **.xlsx** e **.csv**.

## Passo a passo

1. Abra **Configurações** e, em **Ferramentas e suporte**, clique em **Importar base**.

![Cartão Importar base em Ferramentas e suporte](/images/manual/primeiros-passos/importar-uma-planilha-1.webp)

2. Escolha o arquivo ou arraste até o quadro (1).
3. Confira de qual coluna vem cada informação (2) e ajuste o que estiver trocado. O que a sua planilha não traz fica em **não tem na planilha**.
4. Clique em **Conferir a base** (3). Nada foi gravado ainda.

![Arquivo escolhido (1), colunas reconhecidas (2) e o botão Conferir a base (3)](/images/manual/primeiros-passos/importar-uma-planilha-2.webp)

5. Leia o que vai acontecer com cada nome. **liga a** usa o cadastro que já existe. **cria** faz um novo.

![Conferência dos corretores, coordenadores e agências: o que liga ao cadastro e o que será criado](/images/manual/primeiros-passos/importar-uma-planilha-3.webp)

6. Escolha a etapa em que cada situação da planilha entra (1). Para deixar linhas de fora, escolha **Não importar estas linhas**.
7. Leia quantos processos são novos e quantos já existem. Em **Ver linhas puladas** estão a linha da planilha, o cliente e o motivo.
8. Se aparecer o quadro de aviso (2), confira a lista. São clientes que já têm processo e podem ficar repetidos. Desmarque **Importar também estas linhas** para deixá-las de fora.
9. Clique em **Importar agora** (3).

![Situação ligada à etapa (1), linhas com aviso (2) e o botão Importar agora (3)](/images/manual/primeiros-passos/importar-uma-planilha-4.webp)

10. Espere a mensagem **Importação concluída** e clique em **Abrir o pipeline**.

![Fim da importação, com o total de processos criados, o link para abrir o quadro e as linhas que entraram com aviso](/images/manual/primeiros-passos/importar-uma-planilha-5.webp)

> **Dica:** teste antes com duas ou três linhas. Depois importe a planilha inteira: as que já entraram são puladas, se a planilha tiver CPF, empreendimento e unidade.

## Se o processo já existe

O sistema reconhece quem já está no Repasse e pula a linha. Quando falta dado para ter certeza, a linha entra com aviso. Nada do que está gravado é alterado.

- **Com CPF:** é o mesmo processo quando batem o CPF, o empreendimento e a unidade. A linha é pulada.
- **Com CPF, mas sem empreendimento ou unidade de um dos lados:** a linha entra com aviso. Pode ser o mesmo processo pela metade ou a segunda compra do cliente. O aviso diz o que falta e onde.
- **Sem CPF:** precisam bater o nome, o empreendimento e a unidade.
- **Arquivados** também contam como já existentes.
- **Linha repetida na própria planilha** entra uma vez só.

O mesmo cliente com outra unidade entra como processo novo. Para isso, a planilha precisa ter a coluna da unidade.

## O que não entra

- Valores e telefone. Complete na ficha de cada processo.
- Analista e regional que não existem: cadastre antes de importar.
- Senha dos corretores criados: eles entram só com o nome. Complete o cadastro para que façam login.

## Dúvidas comuns

**Uma situação apareceu como "sem etapa igual".** A planilha usa um nome que o seu fluxo não tem. Escolha a etapa mais próxima.

**Uma linha foi pulada e não devia.** Confira o CPF e a unidade dela na planilha. Se for outra unidade do mesmo cliente, preencha a coluna da unidade e importe de novo.

**Uma linha entrou com aviso e era o mesmo processo.** Abra os dois, fique com o mais completo e [arquive o outro](/manual/repasse/arquivar-e-desarquivar). A lista das linhas com aviso aparece de novo no fim da importação.

**Importei errado. Dá para desfazer?** Não há botão de desfazer. Arquive ou exclua os processos pela Listagem do Repasse.

**Serve para leads?** Não. Esta ferramenta cria processos no Repasse.

## Veja também

- [Conhecer o quadro do Repasse](/manual/repasse/conhecer-o-quadro)
- [Editar os dados do processo](/manual/repasse/editar-os-dados)
- [Cadastrar um corretor](/manual/configuracoes/cadastrar-corretor)
