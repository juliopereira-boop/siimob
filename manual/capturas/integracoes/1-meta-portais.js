// Meta Lead Ads e portais (ZAP, VivaReal e OLX).
const { palco } = require('../../ferramentas/palco');
const { solto, area } = require('./comum');
process.env.LANGUAGE = 'pt_BR';

palco('integracoes', async ({ abrir, foto, calmo, sql }) => {
  const TELA = { width: 1280, height: 1000 };
  const agora = Date.now();
  const em = dias => new Date(agora + dias * 864e5).toISOString();
  // ── A Meta de mentira ──────────────────────────────────────────────────────
  const m = {
    connected: false,
    ativo: true,
    paginas: [
      { id: 'p1', name: 'Vila Nova Imóveis', selected: false, todos_formularios: false },
      { id: 'p2', name: 'Residencial Farol', selected: false, todos_formularios: false }
    ],
    forms: {
      p1: [
        {
          id: 'f1',
          name: 'Parque dos Mangues: quero saber mais',
          status: 'ACTIVE',
          selected: false,
          funil: null
        },
        { id: 'f2', name: 'Aluguel no Renascença', status: 'ACTIVE', selected: false, funil: null },
        { id: 'f3', name: 'Campanha de 2025', status: 'ARCHIVED', selected: false, funil: null }
      ],
      p2: [
        {
          id: 'f4',
          name: 'Residencial Farol: agende sua visita',
          status: 'ACTIVE',
          selected: false,
          funil: null
        }
      ]
    },
    leads: []
  };
  const meta = b => {
    if (b.action === 'status')
      return m.connected
        ? {
            connected: true,
            connected_at: em(-12),
            token_expires_at: em(48),
            data_access_expires_at: em(78),
            ativo: m.ativo
          }
        : { connected: false };
    if (b.action === 'complete') {
      m.connected = true;
      return { ok: true, slug: 'vilanova' };
    }
    if (b.action === 'pages') return { pages: m.paginas };
    if (b.action === 'save_pages') {
      m.paginas.forEach(p => (p.selected = b.page_ids.includes(p.id)));
      return { pages: b.page_ids.map(id => ({ id, recebendo: true })) };
    }
    if (b.action === 'subscribe')
      return { pages: m.paginas.filter(p => p.selected).map(p => ({ id: p.id, recebendo: true })) };
    if (b.action === 'forms') return { forms: m.forms[b.page_id] };
    if (b.action === 'save_forms') {
      m.forms[b.page_id].forEach(f =>
        Object.assign(f, { selected: b.form_ids.includes(f.id), funil: (b.funis || {})[f.id] || null })
      );
      return { ok: true };
    }
    if (b.action === 'leads') return { leads: m.leads };
    if (b.action === 'set_active') m.ativo = b.ativo;
    if (b.action === 'disconnect') m.connected = false;
    if (b.action === 'reprocessar')
      m.leads.forEach(l =>
        Object.assign(l, {
          status: l.status === 'erro' ? 'criado' : l.status,
          detalhe: l.status === 'erro' ? null : l.detalhe
        })
      );
    return { ok: true };
  };
  const funcoes = { 'meta-connect': meta };

  // ── Conectar ───────────────────────────────────────────────────────────────
  let p = await abrir('configuracoes/integracoes', { tela: TELA, funcoes });
  await p.waitForSelector('#meta-connect-btn:not([hidden])');
  await foto(p, 'conectar-a-meta-1', { de: '#meta-card', folga: 12, marcas: ['#meta-connect-btn'] });
  p = await abrir('/meta-callback.html?code=manual&state=manual', {
    tela: { width: 900, height: 420 },
    funcoes
  });
  await p.waitForSelector('text=Conta autorizada');
  await foto(p, 'conectar-a-meta-2', { marcas: ['#back'] });
  p = await abrir('configuracoes/integracoes', { tela: TELA, funcoes });
  await p.waitForSelector('#meta-config-open:not([hidden])');
  await foto(p, 'conectar-a-meta-3', {
    de: '#meta-card',
    folga: 12,
    marcas: [
      { em: '#meta-status', n: 1 },
      { em: '#meta-config-open', n: 2 }
    ]
  });

  p = await abrir('configuracoes/integracoes', { tela: { width: 1000, height: 1100 }, funcoes });
  // ── Páginas e formulários ──────────────────────────────────────────────────
  await p.click('#meta-config-open');
  await p.waitForSelector('#meta-pages-list .mi-item');
  await p.locator('#meta-pages-list .mi-item', { hasText: 'Vila Nova Imóveis' }).click();
  await foto(p, 'escolher-paginas-e-formularios-1', {
    de: await area(p, ['.mi-topo-config', '#meta-pages-save'], 14, 34, 16),
    folga: 0,
    marcas: [
      { em: p.locator('#meta-pages-list .mi-item').first(), n: 1 },
      { em: '#meta-pages-save', n: 2 }
    ]
  });
  await p.click('#meta-pages-save');
  await p.waitForSelector('.mi-pagina .mi-formulario');
  await calmo(p, 400);
  await p.locator('.mi-formulario', { hasText: 'Parque dos Mangues' }).locator('.mi-item').click();
  await p.locator('.mi-formulario', { hasText: 'Aluguel no Renascença' }).locator('.mi-item').click();
  await p
    .locator('.mi-formulario', { hasText: 'Aluguel no Renascença' })
    .locator('select')
    .selectOption('locacao');
  const bloco = p.locator('#meta-config .mi-bloco').nth(1);
  await bloco.scrollIntoViewIfNeeded();
  await foto(p, 'escolher-paginas-e-formularios-2', {
    de: await area(p, bloco, -8, 34, 0),
    folga: 0,
    marcas: [
      { em: p.locator('.mi-formulario', { hasText: 'Aluguel no Renascença' }).locator('.mi-item'), n: 1 },
      { em: p.locator('.mi-formulario', { hasText: 'Aluguel no Renascença' }).locator('select'), n: 2 },
      { em: p.locator('[data-acao=metaSalvarFormularios]'), n: 3 }
    ]
  });
  await p.click('[data-acao=metaSalvarFormularios]');
  await p.waitForSelector('text=Salvo: 2 formulário(s)');
  await foto(p, 'escolher-paginas-e-formularios-3', {
    de: await area(p, '.mi-pagina', 16, 34),
    folga: 0,
    marcas: [
      { em: solto(p, '.mi-pagina-msg', 14), n: 1 },
      { em: solto(p, '.mi-todos', 6), n: 2 }
    ]
  });

  // ── Leads que chegaram ─────────────────────────────────────────────────────
  const lead = (min, nome, formulario, status, detalhe = null) => ({
    quando: new Date(agora - min * 6e4).toISOString(),
    lead: nome,
    formulario,
    status,
    detalhe
  });
  m.leads = [
    lead(8, 'Marina Teles', 'Parque dos Mangues: quero saber mais', 'criado'),
    lead(52, 'Otto Meireles', 'Parque dos Mangues: quero saber mais', 'erro', 'meta_indisponivel'),
    lead(190, 'Lívia Monteiro', 'Aluguel no Renascença', 'criado'),
    lead(410, 'Lívia Monteiro', 'Aluguel no Renascença', 'duplicado'),
    lead(1500, 'Murilo Antunes', 'Campanha de 2025', 'ignorado', 'formulario_nao_marcado')
  ];
  p = await abrir('configuracoes/integracoes', { tela: { width: 1000, height: 1100 }, funcoes });
  await p.click('#meta-config-open');
  await p.waitForSelector('#meta-leads .mi-lead');
  const ult = p.locator('#meta-config .mi-bloco').nth(2);
  await ult.scrollIntoViewIfNeeded();
  await foto(p, 'acompanhar-os-leads-da-meta-1', {
    de: await area(p, ult, -8, 34, 6),
    folga: 0,
    marcas: [
      { em: solto(p, p.locator('#meta-leads .mi-lead').nth(1).locator('.mi-lead-s')), n: 1 },
      { em: '#meta-reprocessar', n: 2 }
    ]
  });
  await p.click('#meta-reprocessar');
  await calmo(p, 700);
  await foto(p, 'acompanhar-os-leads-da-meta-2', { de: await area(p, ult, -8, 34, 6), folga: 0 });

  // ── Pausar e desconectar ───────────────────────────────────────────────────
  await p.evaluate(() => window.scrollTo(0, 0));
  await foto(p, 'pausar-ou-desconectar-a-meta-1', {
    de: await area(p, ['.mi-topo-config', '#meta-pages-save'], 14, 34, 16),
    folga: 0,
    marcas: [
      { em: '#meta-ativo-btn', n: 1 },
      { em: '.mi-acoes-conta [data-acao=metaConectar]', n: 2 },
      { em: '#meta-desconectar-btn', n: 3 }
    ]
  });
  await p.click('#meta-ativo-btn');
  await p.waitForSelector('#meta-inativa:not([hidden])');
  await foto(p, 'pausar-ou-desconectar-a-meta-2', {
    de: await area(p, ['.mi-topo-config', '#meta-config-message'], 14, 34, 8),
    folga: 0,
    marcas: ['#meta-ativo-btn']
  });

  // ── Portais ────────────────────────────────────────────────────────────────
  p = await abrir('configuracoes/integracoes', { tela: { width: 1280, height: 1500 }, funcoes });
  await p.waitForSelector('[data-acao=portaisAtivar]');
  await foto(p, 'receber-leads-dos-portais-1', {
    de: '#portais-card',
    folga: 12,
    marcas: ['[data-acao=portaisAtivar]']
  });
  await p.click('[data-acao=portaisAtivar]');
  await p.waitForSelector('#portais-url');
  // O endereço traz o código da empresa: na foto vai um que não existe.
  const fingir = q =>
    q.evaluate(
      () =>
        (document.getElementById('portais-url').value =
          'https://endereco-do-siimob.exemplo.com/portais/CODIGO-DA-SUA-EMPRESA')
    );
  await fingir(p);
  await foto(p, 'receber-leads-dos-portais-2', {
    de: await area(p, ['#portais-card .mi-topo', '#portais-card .mi-passos'], 14, 34, 14),
    folga: 0,
    marcas: [
      { em: '#portais-copiar', n: 1 },
      { em: solto(p, '#portais-card .mi-passos', 6), n: 2 }
    ]
  });
  await p.selectOption('#portais-venda', 'vendas');
  await p.selectOption('#portais-aluguel', 'locacao');
  await foto(p, 'receber-leads-dos-portais-3', {
    de: await area(p, p.locator('#portais-card .mi-bloco').nth(1), -2, 34, 10),
    folga: 0,
    marcas: ['[data-acao=portaisSalvarFunis]']
  });
  await p.click('[data-acao=portaisSalvarFunis]');
  await p.waitForSelector('text=Funis salvos.');

  const codigo = sql(`select codigo from a1_portais_conexao where tenant_id = demo.t()`);
  const portal = (n, nome, fone, anuncio, tipo, negocio, resto = {}) =>
    sql(
      `select a1_portais_receber('${codigo}', '${JSON.stringify({ externo: 'manual-' + n, nome, telefone: fone, email: `${n}@exemplo.com`, anuncio, tipo, negocio, ...resto })}'::jsonb)`
    );
  portal('p1', 'Regina Falcão', '98900003001', 'PM-204', 'CONTACT_FORM', 'venda');
  portal('p2', 'Silas Moura', '98900003002', 'RF-401', 'VISIT_REQUEST', 'venda');
  portal('p3', 'Regina Falcão', '98900003001', 'PM-302', 'CLICK_WHATSAPP', 'venda');
  portal('p4', 'Teodora Reis', '98900003004', '', 'PHONE_VIEW', 'aluguel', { sem_anuncio: true });
  sql(
    `update a1_portais_recebidos set recebido_em = now() - (split_part(externo, 'p', 2)::int * interval '37 minutes')`
  );
  await p.click('[data-acao=portaisAtualizar]');
  await p.waitForSelector('#portais-leads .mi-lead');
  await fingir(p);
  await foto(p, 'acompanhar-os-leads-dos-portais-1', {
    de: await area(p, [p.locator('#portais-card .mi-bloco').nth(2), '[data-acao=portaisTrocar]'], -2, 34, 14),
    folga: 0,
    marcas: [
      { em: '[data-acao=portaisReprocessar]', n: 1 },
      { em: '[data-acao=portaisInativar]', n: 2 },
      { em: '[data-acao=portaisTrocar]', n: 3 }
    ]
  });
  await p.click('[data-acao=portaisInativar]');
  await p.waitForSelector('#portais-card .mi-faixa');
  await fingir(p);
  await foto(p, 'acompanhar-os-leads-dos-portais-2', {
    de: await area(p, ['#portais-card .mi-topo', '#portais-card .mi-passos'], 14, 34, 14),
    folga: 0,
    marcas: ['#portais-card .mi-faixa']
  });
});
