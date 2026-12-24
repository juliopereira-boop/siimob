---
titulo: Conectar a Clicksign ou a ZapSign
resumo: Cole a chave da conta da empresa e envie contratos para assinar pelo SIIMOB.
grupo: Contratos e registro
ordem: 310
busca: assinatura eletrônica, assinar contrato, clicksign, zapsign, chave, token, ambiente de teste
---

Com a conta conectada, o contrato da Venda e da Locação vai direto para o e-mail de quem assina. Quando todos assinam, o SIIMOB marca o contrato como assinado.

> **Quem pode:** só o gestor, em empresas com o módulo Venda ou Locação. A empresa precisa ter conta na Clicksign ou na ZapSign.

## Passo a passo

1. Abra **Configurações**, depois **Integrações**, e vá ao cartão **Assinatura eletrônica**.
2. Na linha da Clicksign ou da ZapSign, clique em **Conectar**.

![Cartão Assinatura eletrônica com o botão Conectar da Clicksign](/images/manual/integracoes/conectar-a-assinatura-eletronica-1.webp)

3. Pegue a chave no site do provedor. Os passos aparecem na tela e estão logo abaixo.
4. Cole a chave (1) e escolha o **Ambiente** (2). Use **Produção** para contratos de verdade.
5. Clique em **Conectar** (3).

![Chave da Clicksign (1), Ambiente (2) e o botão Conectar (3)](/images/manual/integracoes/conectar-a-assinatura-eletronica-2.webp)

O selo muda para **Conectado** (1) e a mensagem confirma (2). A primeira conta vira a padrão.

![Selo Conectado (1) e a confirmação Clicksign conectada (2)](/images/manual/integracoes/conectar-a-assinatura-eletronica-3.webp)

> **Atenção:** o ambiente **Teste (sem valor legal)** serve só para experimentar. Contrato assinado nele não vale.

## Onde pegar a chave

- **Clicksign:** abra Configurações e depois API. Clique em Gerar Access Token, dê o nome SIIMOB e copie. Na mesma página, associe o e-mail do responsável e salve.
- **ZapSign:** abra Configurações, Integrações e API ZapSign. Copie a chave.

## Trocar a chave

Clique em **Trocar a chave**, cole a nova e conecte. Faça isto quando o selo mostrar **Precisa de atenção** ou quando alguém que conhecia a chave sair da empresa.

## Desconectar

Clique em **Desconectar** e confirme. O aviso diz quantos documentos ainda esperam assinatura. As pessoas continuam podendo assinar no provedor, mas o SIIMOB deixa de acompanhar.

## Dúvidas comuns

**Quem paga cada documento?** A empresa, direto ao provedor, conforme o plano da conta.

**Que arquivo posso enviar?** PDF de até 10 MB.

**A Clicksign recusa os envios.** Confira se o e-mail do responsável foi associado à chave, no site dela.

**O plano não inclui envio.** Alguns planos dos provedores não liberam conexão com outros sistemas. Fale com o suporte deles.

## Veja também

- [Conectar a DocuSign](/manual/integracoes/conectar-a-docusign)
- [Enviar o contrato de venda para assinatura](/manual/venda/enviar-para-assinatura)
- [Enviar o contrato de locação para assinatura](/manual/locacao/enviar-para-assinatura)
