// Hub, regras gerais, empreendimentos, parceiros, listas do repasse e de Leads.
const { palco } = require('../../ferramentas/palco');
const { campo, vista, janela, tela } = require('./comum');

palco('configuracoes', async ({ abrir, foto, calmo, sql }) => {
  // As três telas de despachantes, bancos e cartórios pedem a tabela por outro
  // nome; aqui ela existe com os dois, para o roteiro mostrar a tela funcionando.
  sql(`create view despachantes with (security_invoker) as select * from a1_despachantes;
       create view bancos with (security_invoker) as select * from a1_bancos;
       create view cartorios with (security_invoker) as select * from a1_cartorios;
       grant all on despachantes, bancos, cartorios to anon, authenticated;
       notify pgrst, 'reload schema'`);

  // ── O hub ──
  let p = await abrir('configuracoes');
  await foto(p, 'conhecer-as-configuracoes-1', {
    marcas: [
      { em: '.sb-mod.ativo', n: 1 },
      { em: '#cfg-busca', n: 2 }
    ]
  });
  await p.fill('#cfg-busca', 'corretor');
  await foto(p, 'conhecer-as-configuracoes-2', { altura: 400, marcas: ['#cfg-busca'] });

  // ── Regras gerais ──
  p = await abrir('configuracoes/geral', { tela });
  await foto(p, 'definir-regras-gerais-1', { de: vista('geral'), marcas: ['#geral-lista'] });
  await p.locator('#geral-lista input[type=checkbox]').nth(1).check();
  await p.click('[data-acao=geralSalvar]');
  await calmo(p, 400);
  await foto(p, 'definir-regras-gerais-2', {
    de: ['#geral-lista', '[data-acao=geralSalvar]', '#geral-aviso'],
    marcas: ['[data-acao=geralSalvar]']
  });

  // ── Empreendimentos ──
  p = await abrir('configuracoes/parceiros/empreendimentos', { tela });
  await foto(p, 'cadastrar-empreendimento-1', {
    de: vista('empreendimentos'),
    marcas: ['[data-acao=openEmprModal]:text("+ Novo empreendimento")']
  });
  await p.click('[data-acao=openEmprModal]:text("+ Novo empreendimento")');
  await calmo(p);
  await p.setViewportSize({ width: 1240, height: 1080 });
  await p.fill('#empr-f-name', 'Alto da Baía');
  await p.selectOption('#empr-f-regional', { label: 'Capital' });
  await p.selectOption('#empr-f-estado', 'MA');
  await calmo(p, 500);
  if ((await p.locator('#empr-f-cidade').evaluate(e => e.tagName)) === 'SELECT')
    await p.selectOption('#empr-f-cidade', { label: 'São Luís' });
  else await p.fill('#empr-f-cidade', 'São Luís');
  await p.fill('#empr-f-qtd', '2');
  await p.fill('#empr-f-pav', '4');
  await p.fill('#empr-f-upf', '4');
  await calmo(p);
  await foto(p, 'cadastrar-empreendimento-2', {
    de: '#empr-form-panel',
    marcas: [
      campo(p, '#empr-f-name', 1, 'div'),
      campo(p, '#empr-f-cidade', 2, 'div'),
      campo(p, '#empr-f-qtd', 3, 'div'),
      campo(p, '#empr-preview', 4, 'div'),
      { em: '#empr-save-btn', n: 5 }
    ]
  });
  await p.click('#empr-save-btn');
  await calmo(p, 1200);
  await p.setViewportSize(tela);
  await p.waitForTimeout(3500);
  await foto(p, 'cadastrar-empreendimento-3', { de: vista('disp-unidades') });

  // ── Regionais ──
  p = await abrir('configuracoes/parceiros/regionais', { tela });
  await p.fill('#reg-new', 'Litoral');
  await foto(p, 'cadastrar-regionais-1', {
    de: ['#reg-new', '#regionais-list', '#cfg-view-regionais button[data-acao=addRegional]'],
    marcas: [
      { em: '#reg-new', n: 1 },
      { em: '#cfg-view-regionais button[data-acao=addRegional]', n: 2 }
    ]
  });
  await p.locator('#cfg-view-regionais button[data-acao=addRegional]').click();
  await calmo(p, 600);
  await foto(p, 'cadastrar-regionais-2', {
    de: ['#reg-new', '#regionais-list'],
    marcas: [p.locator('#regionais-list > *', { hasText: 'Litoral' }).last()]
  });

  // ── Imobiliárias ──
  p = await abrir('configuracoes/parceiros/imobiliarias', { tela });
  await foto(p, 'cadastrar-imobiliaria-1', {
    de: vista('imobiliarias'),
    marcas: ['[data-acao=openImob]:text("+ Nova imobiliária")']
  });
  await p.click('[data-acao=openImob]:text("+ Nova imobiliária")');
  await p.fill('#imob-f-name', 'Porto Belo Imóveis');
  await p.fill('#imob-f-cnpj', '00001000000100');
  await p.fill('#imob-f-email', 'contato@portobelo.exemplo.com');
  await p.fill('#imob-f-phone', '98900001001');
  await p.fill('#imob-f-region', 'São Luís');
  await p.fill('#imob-f-site', 'portobelo.exemplo.com');
  await foto(p, 'cadastrar-imobiliaria-2', {
    de: janela('imob'),
    marcas: [campo(p, '#imob-f-name', 1), { em: '#imob-save-btn', n: 2 }]
  });
  await p.click('#imob-save-btn');
  await calmo(p, 700);
  await foto(p, 'cadastrar-imobiliaria-3', {
    de: vista('imobiliarias'),
    marcas: [p.locator('#imob-tbody tr', { hasText: 'Porto Belo' })]
  });

  // ── Despachantes, bancos e cartórios ──
  const painel = v => `#cfg-view-${v} .panel`;
  p = await abrir('configuracoes/parceiros/despachantes', { tela });
  await foto(p, 'cadastrar-despachante-1', {
    de: painel('despachantes'),
    marcas: ['[data-acao=openDespModal]:visible']
  });
  await p.click('[data-acao=openDespModal]:visible');
  await p.fill('#desp-nome', 'Trâmite Certo Despachos');
  await p.fill('#desp-cpf', '00001100000100');
  await p.fill('#desp-email', 'contato@tramite.exemplo.com');
  await p.fill('#desp-tel', '98900001101');
  await foto(p, 'cadastrar-despachante-2', { de: janela('desp'), marcas: ['[data-acao=saveDespachante]'] });
  await p.click('[data-acao=saveDespachante]');
  await calmo(p, 600);

  p = await abrir('configuracoes/repasse/bancos', { tela });
  await p.click('[data-acao=openBancoModal]:visible');
  await p.fill('#banco-nome', 'Banco da Ilha');
  await p.fill('#banco-codigo', '903');
  await foto(p, 'cadastrar-bancos-e-cartorios-1', { de: janela('banco'), marcas: ['[data-acao=saveBanco]'] });
  await p.click('[data-acao=saveBanco]');
  await calmo(p, 600);
  await foto(p, 'cadastrar-bancos-e-cartorios-2', {
    de: painel('bancos'),
    marcas: ['[data-acao=openBancoModal]:visible']
  });
  p = await abrir('configuracoes/repasse/cartorios', { tela });
  await p.click('[data-acao=openCartorioModal]:visible');
  await p.fill('#cart-nome', '3º Registro de Imóveis');
  await p.fill('#cart-mun', 'São José de Ribamar');
  await p.fill('#cart-uf', 'MA').catch(() => p.selectOption('#cart-uf', 'MA'));
  await p.fill('#cart-cns', '00.003-3');
  await foto(p, 'cadastrar-bancos-e-cartorios-3', {
    de: janela('cartorio'),
    marcas: ['[data-acao=saveCartorio]']
  });

  // ── Convênios, modalidades e agências ──
  p = await abrir('configuracoes/repasse/agencias', { tela });
  await foto(p, 'cadastrar-convenios-modalidades-e-agencias-1', {
    de: vista('agencias'),
    marcas: ['#cfg-view-agencias [data-acao=openSimples]:text("+ Nova agência")']
  });
  await p.click('#cfg-view-agencias [data-acao=openSimples]:text("+ Nova agência")');
  await p.fill('#simples-numero', '0003');
  await p.fill('#simples-nome', 'Cohama');
  await foto(p, 'cadastrar-convenios-modalidades-e-agencias-2', {
    de: janela('simples'),
    marcas: ['#simples-save-btn']
  });
  p = await abrir('configuracoes/repasse/convenios', { tela });
  await foto(p, 'cadastrar-convenios-modalidades-e-agencias-3', { de: vista('convenios') });

  // ── Listas de Leads ──
  p = await abrir('configuracoes/leads/origens', { tela });
  await p.click('[data-acao=leadsCadEditar][data-i="-1"]');
  await p.fill('#lc-origens-name', 'Feirão da casa própria');
  await p.selectOption('#lc-origens-tipo', 'Presencial');
  await p.fill('#lc-origens-custo', '12');
  await foto(p, 'cadastrar-origens-de-lead-1', {
    de: vista('lead-origens'),
    marcas: [
      { em: '[data-acao=leadsCadEditar][data-i="-1"]', n: 1 },
      campo(p, '#lc-origens-name', 2, 'div'),
      campo(p, '#lc-origens-custo', 3, 'div'),
      { em: '[data-acao=leadsCadGravar]', n: 4 }
    ]
  });
  await p.click('[data-acao=leadsCadGravar]');
  await calmo(p, 600);
  await foto(p, 'cadastrar-origens-de-lead-2', {
    de: vista('lead-origens'),
    marcas: [p.locator('#leads-cad-origens tr', { hasText: 'Feirão' })]
  });

  p = await abrir('configuracoes/leads/motivos-perda', { tela });
  await p.click('[data-acao=leadsCadEditar][data-i="-1"]');
  await p.fill('#lc-motivos_perda-name', 'Desistiu da compra');
  await foto(p, 'cadastrar-motivos-de-perda-1', {
    de: vista('lead-motivos_perda'),
    marcas: [campo(p, '#lc-motivos_perda-name', 1, 'div'), { em: '[data-acao=leadsCadGravar]', n: 2 }]
  });
  await p.click('[data-acao=leadsCadGravar]');
  await calmo(p, 600);
  await foto(p, 'cadastrar-motivos-de-perda-2', {
    de: vista('lead-motivos_perda'),
    marcas: [p.locator('#leads-cad-motivos_perda tr', { hasText: 'Desistiu' })]
  });

  p = await abrir('configuracoes/leads/modelos-msg', { tela });
  await p.click('[data-acao=leadsCadEditar][data-i="-1"]');
  await p.fill('#lc-modelos_msg-name', 'Pedir documentos');
  await p.selectOption('#lc-modelos_msg-canal', 'WhatsApp');
  await p.fill(
    '#lc-modelos_msg-corpo',
    'Oi! Para seguir com a sua análise, preciso do RG ou CNH e do comprovante de renda. Pode me enviar por aqui?'
  );
  await foto(p, 'cadastrar-mensagens-padrao-1', {
    de: vista('lead-modelos_msg'),
    marcas: [
      campo(p, '#lc-modelos_msg-canal', 1, 'div'),
      campo(p, '#lc-modelos_msg-corpo', 2, 'div'),
      { em: '[data-acao=leadsCadGravar]', n: 3 }
    ]
  });
  await p.click('[data-acao=leadsCadGravar]');
  await calmo(p, 600);
  await foto(p, 'cadastrar-mensagens-padrao-2', {
    de: vista('lead-modelos_msg'),
    marcas: [p.locator('#leads-cad-modelos_msg tr', { hasText: 'Pedir documentos' })]
  });

  p = await abrir('configuracoes/leads/tags', { tela });
  await p.click('[data-acao=leadsCadEditar][data-i="-1"]');
  await p.fill('#lc-tags-name', 'Quer visitar');
  await p.fill('#lc-tags-color', '#7c3aed');
  await foto(p, 'cadastrar-tags-de-lead-1', {
    de: vista('lead-tags'),
    marcas: [campo(p, '#lc-tags-color', 1, 'div'), { em: '[data-acao=leadsCadGravar]', n: 2 }]
  });
  await p.click('[data-acao=leadsCadGravar]');
  await calmo(p, 600);
  await foto(p, 'cadastrar-tags-de-lead-2', {
    de: vista('lead-tags'),
    marcas: [p.locator('#leads-cad-tags tr', { hasText: 'Quer visitar' })]
  });

  p = await abrir('configuracoes', { tela: { width: 1240, height: 2600 } });
  await foto(p, 'cadastrar-outras-listas-de-leads-1', {
    de: ['#cfg-sec-leads', '#cfg-cards-leads'],
    folga: 8
  });
  p = await abrir('configuracoes/leads/tipos-visita', { tela });
  await p.locator('[data-acao=leadsCadEditar][data-i="0"]').click();
  await foto(p, 'cadastrar-outras-listas-de-leads-2', {
    de: vista('lead-tipos_visita'),
    marcas: ['[data-acao=leadsCadGravar]']
  });
});
