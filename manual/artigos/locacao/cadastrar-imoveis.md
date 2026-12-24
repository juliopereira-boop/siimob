---
titulo: Cadastrar um imóvel para locação
resumo: Registre o endereço, as características e a parte de cada proprietário.
grupo: Cadastros
ordem: 30
busca: casa, apartamento, sala, dono, percentual, condomínio, IPTU, disponível
---

Cadastre o imóvel antes do contrato. É daqui que saem o endereço do documento e a divisão do repasse entre os donos.

> **Quem pode:** o gestor, com o módulo **Locação** contratado.

## Cadastrar

1. Clique em **Locação** e depois em **Imóveis**.
2. Clique em **+ Novo imóvel**.

![Tela Imóveis com o botão + Novo imóvel](/images/manual/locacao/cadastrar-imoveis-1.webp)

3. Escolha **Tipo**, **Finalidade** e **Situação**.
4. Preencha o endereço. Só o **Logradouro** é obrigatório.
5. Informe **Área (m²)**, **Quartos** e **Vagas**.
6. Preencha **Aluguel pedido (R$)**, **Condomínio (R$/mês)** e **IPTU (R$/mês)**.

![Janela Novo imóvel com endereço, características e valores](/images/manual/locacao/cadastrar-imoveis-2.webp)

O **ID** do imóvel, como IM-0001, é criado ao salvar.

## Informar os proprietários

1. Em **Proprietários e a parte de cada um**, escolha o dono e a porcentagem.
2. Se houver mais de um, clique em **+ Proprietário** e repita.
3. Confira se aparece **Soma: 100%**.
4. Clique em **Salvar**.

![Dois proprietários com 60% e 40%, somando 100%](/images/manual/locacao/cadastrar-imoveis-3.webp)

> **Atenção:** o sistema deixa salvar o imóvel com outra soma, mas não deixa ativar um contrato enquanto as partes não somarem 100%.

## Entender a situação

- **Disponível**: pode ser alugado.
- **Alugado**: tem contrato ativo. O sistema muda sozinho ao ativar e devolve para disponível ao encerrar.
- **Em manutenção** e **Inativo**: você escolhe.

## Dúvidas comuns

**O proprietário não está na lista.** Cadastre-o em **Pessoas** com o papel **Proprietário** e volte.

**O condomínio e o IPTU entram na cobrança?** Só se você incluir como encargo no contrato.

**O imóvel foi vendido.** Clique em **Editar** e troque o proprietário. Os próximos repasses seguem a divisão nova.

## Veja também

- [Cadastrar proprietários, inquilinos e fiadores](/manual/locacao/cadastrar-pessoas)
- [Criar um contrato de locação](/manual/locacao/criar-contrato)
