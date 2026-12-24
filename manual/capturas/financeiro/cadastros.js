// Financeiro › Cadastros: ligação com os módulos, contas, categorias, centros,
// carteira, lembrete e correção. No fim, a permissão no perfil.
const roteiro = require('./comum');

roteiro(async ({ abrir, foto, calmo, sql, afastar, campo, bloco, linha, ok, semAviso }) => {
  const tela = { width: 1480, height: 3400 };
  let p = await abrir('financeiro/cadastros', { tela });
  const titulo = t => bloco(p, t).locator('h3');
  // O bloco inteiro, com a janela aberta voltando ao tamanho normal.
  const janela = async () => {
    await p.setViewportSize({ width: 1480, height: 860 });
    await calmo(p, 100);
  };
  const cheio = async () => {
    await p.setViewportSize(tela);
    await semAviso(p);
  };

  // ── Ligação com os outros módulos ──
  await p.locator('#fc-prazo').fill('20');
  await foto(p, 'ligar-aos-outros-modulos-1', {
    de: bloco(p, 'Ligação com os outros módulos'),
    folga: 14,
    marcas: [
      { em: campo(p, '#fc-repasse'), n: 1 },
      { em: campo(p, '#fc-registro'), n: 2 },
      { em: campo(p, '#fc-prazo'), n: 3 },
      { em: campo(p, '#fc-conta'), n: 4 }
    ]
  });
  await p.locator('[data-acao="fnSalvarConfig"]').click();
  await p.locator('.lc-toast').waitFor();
  await semAviso(p);

  // ── Contas ──
  await foto(p, 'cadastrar-contas-1', {
    de: bloco(p, 'Contas'),
    folga: 8,
    marcas: ['[data-acao="fnNovaConta"]']
  });
  await p.locator('[data-acao="fnNovaConta"]').click();
  await janela();
  await p.fill('#fo-nome', 'Banco Litoral PJ');
  await p.fill('#fo-banco', 'Banco Litoral');
  await p.fill('#fo-ag', '0210');
  await p.fill('#fo-conta', '55810-3');
  await p.fill('#fo-saldo', '12500');
  await foto(p, 'cadastrar-contas-2', {
    de: '.lc-modal',
    marcas: [campo(p, '#fo-saldo'), campo(p, '#fo-saldo-em')]
  });
  await ok(p).click();
  await linha(p, 'Banco Litoral PJ').waitFor();
  await cheio();
  await linha(p, 'Banco Litoral PJ').getByText('Editar').click();
  await p.uncheck('#fo-ativo');
  await ok(p).click();
  await linha(p, 'Banco Litoral PJ', 'Inativa').waitFor();
  await semAviso(p);
  await foto(p, 'cadastrar-contas-3', {
    de: bloco(p, 'Contas'),
    folga: 8,
    marcas: [linha(p, 'Banco Litoral PJ').getByText('Inativa')]
  });

  // ── Categorias ──
  await foto(p, 'organizar-categorias-1', {
    de: bloco(p, 'Categorias'),
    folga: 8,
    marcas: ['[data-acao="fnNovaCategoria"]']
  });
  await p.locator('[data-acao="fnNovaCategoria"]').click();
  await janela();
  await p.fill('#fa-nome', 'Treinamento da equipe');
  await p.selectOption('#fa-grupo', { label: 'Despesas operacionais' });
  await foto(p, 'organizar-categorias-2', { de: '.lc-modal', marcas: [campo(p, '#fa-grupo')] });
  await ok(p).click();
  await linha(p, 'Treinamento da equipe').waitFor();
  await cheio();

  // ── Centros de custo ──
  await foto(p, 'separar-por-centro-de-custo-1', {
    de: bloco(p, 'Centros de custo'),
    folga: 8,
    marcas: [
      { em: '[data-acao="fnNovoCentro"]', n: 1 },
      { em: '[data-acao="fnCentrosEmp"]', n: 2 }
    ]
  });
  await p.locator('[data-acao="fnNovoCentro"]').click();
  await janela();
  await p.fill('#fcc-nome', 'Filial Cohama');
  await p.selectOption('#fcc-tipo', { label: 'Filial' });
  await foto(p, 'separar-por-centro-de-custo-2', { de: '.lc-modal' });
  await ok(p).click();
  await linha(p, 'Filial Cohama').waitFor();
  await cheio();
  await p.locator('[data-acao="fnCentrosEmp"]').click();
  await p.locator('[data-acao="fnCentrosEmp"]').waitFor({ state: 'detached' });
  await semAviso(p);
  await foto(p, 'separar-por-centro-de-custo-3', { de: bloco(p, 'Centros de custo'), folga: 8 });

  // ── Correção por empreendimento ──
  await foto(p, 'definir-a-correcao-das-parcelas-1', {
    de: bloco(p, 'Correção por empreendimento'),
    folga: 8,
    marcas: [linha(p, 'Parque dos Mangues', 'INCC').getByText('Configurar')]
  });
  await linha(p, 'Parque dos Mangues', 'INCC').getByText('Configurar').click();
  await janela();
  await p.fill('#fc-chaves', `${new Date().getFullYear() + 1}-11-30`);
  await p.fill('#fc-jpos', '0,5');
  await foto(p, 'definir-a-correcao-das-parcelas-2', { de: '.lc-modal' });
  await ok(p).click();
  await linha(p, 'Parque dos Mangues', 'INCC').getByText('Editar').waitFor();
  await p.context().close();

  // ── Lembrete pelo WhatsApp ──
  p = await abrir('financeiro/cadastros', {
    tela,
    funcoes: {
      'atendimento-conectores': () => ({
        modelos: [
          {
            status: 'APPROVED',
            suportado: true,
            nome: 'lembrete_parcela',
            idioma: 'pt_BR',
            corpo: 'Olá {{1}}, sua parcela de {{2}} vence em {{3}} ({{4}}). Se já pagou, desconsidere.'
          }
        ]
      })
    }
  });
  await p.locator('[data-acao="fnCartModelos"]').click();
  await p.getByText('modelo(s) aprovado(s).').waitFor();
  await p.selectOption('#fk-escolha', { index: 1 });
  await semAviso(p);
  await foto(p, 'mandar-lembrete-de-parcela-1', {
    de: [p.locator('h4', { hasText: 'Lembrete pelo WhatsApp' }), '[data-acao="fnCartSalvarCfg"]'],
    folga: 26,
    marcas: [
      { em: campo(p, '#fk-lembra'), n: 1 },
      { em: afastar(p.locator('.fn-dias')), n: 2 },
      { em: '[data-acao="fnCartModelos"]', n: 3 },
      { em: '[data-acao="fnCartSalvarCfg"]', n: 4 }
    ]
  });
  await p.locator('[data-acao="fnCartSalvarCfg"]').click();
  await p.getByText('Carteira e lembretes salvos.').waitFor();
  await p.context().close();

  // ── Permissão no perfil ──
  p = await abrir('configuracoes/usuarios/perfis', { tela: { width: 1240, height: 860 } });
  await p
    .locator('#perfis-corpo tr', { hasText: 'Coordenador de vendas' })
    .getByRole('button', { name: 'Editar', exact: true })
    .click();
  const chave = p.locator('.pf-perm[data-chave=gerir_financeiro]');
  await chave.scrollIntoViewIfNeeded();
  await foto(p, 'definir-quem-usa-o-financeiro-1', {
    de: '#modal-perfil-bg .modal',
    marcas: [p.locator('#perfil-permissoes label', { has: chave })]
  });
  await p.context().close();

  // ── Carteira desligada: como ligar ──
  sql(
    'delete from a1_fin_carteiras; update a1_fin_config set carteira_ativa = false, lembrete_ativo = false'
  );
  p = await abrir('financeiro/carteira', { tela: { width: 1480, height: 620 } });
  await foto(p, 'ligar-a-carteira-1', {
    altura: 460,
    marcas: [p.locator('#lc-conteudo').getByText('Ir para Cadastros')]
  });
  await p.locator('#lc-conteudo').getByText('Ir para Cadastros').click();
  await p.setViewportSize(tela);
  await p.check('#fk-ativa');
  await foto(p, 'ligar-a-carteira-2', {
    de: [titulo('Carteira de recebíveis'), p.locator('h4', { hasText: 'Lembrete pelo WhatsApp' })],
    folga: 10,
    marcas: [campo(p, '#fk-ativa')]
  });
  await p.locator('[data-acao="fnCartSalvarCfg"]').click();
  await p.getByText('Carteira e lembretes salvos.').waitFor();
});
