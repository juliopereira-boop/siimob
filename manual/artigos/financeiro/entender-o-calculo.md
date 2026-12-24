---
titulo: Entender o cálculo da comissão
resumo: Saiba qual regra o sistema usou, como chegou ao valor e quando ele é liberado.
grupo: Comissões
ordem: 130
busca: qual regra vale, prioridade, conta da comissão, proporcional, liberação, exemplo de comissão
---

Quando um negócio é criado, o sistema procura as regras e calcula a comissão de cada participante. Leia este artigo quando um valor sair diferente do esperado.

## Um exemplo

Um apartamento foi vendido por R$ 286.000,00. As regras são: 6% para a empresa, e 40% da comissão para o corretor, 10% para o captador e 5% para o coordenador.

![Comissões da venda, com a regra, o valor e a situação de cada pessoa](/images/manual/financeiro/entender-o-calculo-1.webp)

- Empresa: 6% de R$ 286.000,00 = R$ 17.160,00.
- Corretora: 40% de R$ 17.160,00 = R$ 6.864,00.
- Captadora: 10% de R$ 17.160,00 = R$ 1.716,00.
- Coordenadora: 5% de R$ 17.160,00 = R$ 858,00.

## Qual regra vale

Para cada papel vale **uma** regra por negócio. O sistema escolhe nesta ordem:

1. a regra feita para aquele parceiro;
2. a regra do empreendimento;
3. a regra da origem (Venda, Repasse, Registro e assim por diante);
4. a regra geral.

Se duas empatam, vale a de **Prioridade** maior.

Neste outro negócio, o corretor recebeu pela regra do empreendimento, 2% da venda, e não pela regra geral de 40% da comissão.

![Venda em que a regra do empreendimento passou na frente da regra geral](/images/manual/financeiro/entender-o-calculo-2.webp)

> **Dica:** a coluna **Regra** mostra o nome da regra usada. Por isso vale a pena dar nomes claros.

## Quando é liberada

- **Ao receber**: na mesma proporção do que a empresa recebeu. Se entrou metade da comissão da empresa, metade da comissão do corretor é liberada.
- **Na venda**: na hora em que o negócio é criado.
- **Na assinatura**: quando o Repasse chega na etapa de contrato assinado.

A comissão liberada vira uma conta em **A pagar**. Antes disso ela aparece como **Prevista**.

> **Atenção:** se a regra é **Ao receber**, mas a empresa não tem comissão a receber naquele negócio, a comissão é liberada na venda.

## Imposto

Com **Imposto descontado antes (%)** preenchido, o imposto sai da base e o percentual é aplicado no que sobra. Com 10% de imposto, 40% sobre R$ 1.000,00 vira 40% de R$ 900,00.

## Dúvidas comuns

**Mudei a regra e o valor continua igual.** O que já foi calculado não muda sozinho. Use **Recalcular comissões** na ficha do negócio.

**Um participante ficou sem comissão.** Não há regra ativa para o papel dele naquele negócio.

## Veja também

- [Criar uma regra de comissão](/manual/financeiro/criar-regra-de-comissao)
- [Acompanhar e liberar as comissões](/manual/financeiro/acompanhar-comissoes)
- [Ligar o Financeiro aos outros módulos](/manual/financeiro/ligar-aos-outros-modulos)
