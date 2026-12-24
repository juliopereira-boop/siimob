// OpenAI, WhatsApp oficial e WhatsApp por QR Code.
const { palco } = require('../../ferramentas/palco');
const { solto, area } = require('./comum');
process.env.LANGUAGE = 'pt_BR';

palco('integracoes', async ({ abrir, foto, calmo }) => {
  const TELA = { width: 1280, height: 2900 };
  const { qrSvg } = await import('../../../src/shared/utils/autenticador.js');
  const e = {
    ia: {
      configurada: true,
      propria: false,
      plataforma_disponivel: true,
      final: null,
      modelo: 'gpt-4.1-mini',
      teste_ok: true
    },
    whatsapp: {
      servidor_configurado: true,
      estado: 'nao_criado',
      perfil_nome: null,
      numero: null,
      disparo: { pode: true },
      uso: { frio_hoje: 0, hoje: 0, teto_dia: 800, hora: 0, teto_hora: 150 },
      aquecimento: { rotulo: 'Número novo (dias 1 a 3)', dias: 1, por_dia: 20 },
      criar_leads: true
    },
    oficial: {
      configurado: true,
      estado: 'nao_criado',
      connect_url: null,
      reserva_auto: true,
      criar_leads: true
    }
  };
  const modelos = [
    {
      nome: 'boas_vindas',
      categoria: 'MARKETING',
      idioma: 'pt_BR',
      suportado: true,
      corpo: 'Olá {{1}}, aqui é da Vila Nova Imóveis. Temos novidades do {{2}} para você.',
      status: 'APPROVED'
    },
    {
      nome: 'lembrete_visita',
      categoria: 'UTILITY',
      idioma: 'pt_BR',
      suportado: true,
      corpo: 'Oi {{1}}, sua visita está marcada para {{2}}. Podemos confirmar?',
      status: 'APPROVED'
    }
  ];
  const conectores = b => {
    if (b.action === 'status') return e;
    if (b.action === 'ia_salvar') {
      if (b.chave) Object.assign(e.ia, { propria: true, final: b.chave.slice(-4) });
      if (b.modelo) e.ia.modelo = b.modelo;
      return { ok: true, ia: e.ia };
    }
    if (b.action === 'ia_testar')
      return { ok: true, modelos: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'], ia: e.ia };
    if (b.action === 'oficial_conectar') {
      Object.assign(e.oficial, { estado: 'pending', connect_url: 'https://conexao.exemplo.com/vila-nova' });
      return { oficial: e.oficial };
    }
    if (b.action === 'wa_modelos') return { modelos };
    if (b.action === 'modelo_criar') {
      modelos.unshift({
        nome: b.nome,
        categoria: b.categoria,
        idioma: 'pt_BR',
        suportado: true,
        corpo: b.corpo,
        status: 'PENDING'
      });
      return { status: 'PENDING' };
    }
    if (b.action === 'wa_conectar') {
      e.whatsapp.estado = 'aguardando_qr';
      const svg = qrSvg(
        'Exemplo do manual de uso do SIIMOB. Este codigo nao conecta nenhum numero de WhatsApp.'
      );
      return {
        ok: true,
        qr: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
        codigo: 'ABCD-1234',
        whatsapp: e.whatsapp
      };
    }
    return { ok: true, ...e };
  };
  const funcoes = { 'atendimento-conectores': conectores, 'meta-connect': () => ({ connected: false }) };
  const nova = async () => {
    const q = await abrir('configuracoes/integracoes', { tela: TELA, funcoes });
    await q.waitForSelector('#ia-selo:not([hidden])');
    return q;
  };

  // ── OpenAI ─────────────────────────────────────────────────────────────────
  let p = await nova();
  await p.fill('#ia-chave', 'sk-exemplo-do-manual-nao-e-uma-chave-0000');
  await foto(p, 'conectar-a-openai-1', {
    de: '#ia-card',
    folga: 12,
    marcas: [
      { em: solto(p, 'label:has(#ia-chave)'), n: 1 },
      { em: solto(p, 'label:has(#ia-modelo)'), n: 2 },
      { em: '#ia-salvar', n: 3 }
    ]
  });
  await p.click('#ia-salvar');
  await p.waitForSelector('text=Chave conferida e salva.');
  await p.click('#ia-testar');
  await p.waitForSelector('text=Conexão com a OpenAI funcionando.');
  await foto(p, 'conectar-a-openai-2', {
    de: '#ia-card',
    folga: 12,
    marcas: [
      { em: '#ia-testar', n: 1 },
      { em: '#ia-aviso', n: 2 }
    ]
  });

  // ── WhatsApp oficial ───────────────────────────────────────────────────────
  await foto(p, 'conectar-o-whatsapp-oficial-1', { de: '#wo-card', folga: 12, marcas: ['#wo-conectar'] });
  await p.click('#wo-conectar');
  await p.waitForSelector('text=Conclua a conexão na página que abriu.');
  await p.bringToFront();
  await foto(p, 'conectar-o-whatsapp-oficial-2', { de: '#wo-card', folga: 12, marcas: ['#wo-conectar'] });
  Object.assign(e.oficial, {
    estado: 'active',
    connect_url: null,
    numero: '5598900000100',
    limite: 'TIER_1K',
    saude: null
  });
  p = await nova();
  await p.waitForSelector('#wo-modelos .mi-modelo');
  await foto(p, 'conectar-o-whatsapp-oficial-3', {
    de: await area(p, ['#wo-card .mi-topo', p.locator('#wo-card .mi-opcao').last()], 14, 34, 14),
    folga: 0,
    marcas: [
      { em: '#wo-selo', n: 1 },
      { em: solto(p, '#wo-card .mi-opcao'), n: 2 },
      { em: solto(p, p.locator('#wo-card .mi-opcao').last()), n: 3 }
    ]
  });

  // ── Modelos ────────────────────────────────────────────────────────────────
  await p.click('[data-acao=woModeloNovo]');
  await p.fill('#wo-m-nome', 'novas_unidades');
  await p.fill('#wo-m-corpo', 'Olá {{1}}, liberamos novas unidades no {{2}}. Quer receber a tabela?');
  await p.fill('#wo-m-ex', 'Ana; Parque dos Mangues');
  await p.fill('#wo-m-rodape', 'Vila Nova Imóveis');
  await foto(p, 'criar-modelos-de-mensagem-1', {
    de: await area(p, ['#wo-card .mi-modelos .mi-bloco-cab', '[data-acao=woModeloCriar]'], 20, 34, 12),
    folga: 0,
    marcas: [
      { em: '[data-acao=woModeloNovo]', n: 1 },
      { em: solto(p, 'label:has(#wo-m-corpo)'), n: 2 },
      { em: solto(p, 'label:has(#wo-m-ex)'), n: 3 },
      { em: '[data-acao=woModeloCriar]', n: 4 }
    ]
  });
  await p.click('[data-acao=woModeloCriar]');
  await p.waitForSelector('#wo-modelos >> text=novas_unidades');
  await foto(p, 'criar-modelos-de-mensagem-2', {
    de: await area(p, ['#wo-card .mi-modelos .mi-bloco-cab', '#wo-modelos'], 14, 34, 14),
    folga: 0,
    marcas: [p.locator('#wo-modelos .mi-modelo').first().locator('.mi-st')]
  });

  // ── WhatsApp por QR Code ───────────────────────────────────────────────────
  e.oficial.estado = 'nao_criado';
  p = await nova();
  await foto(p, 'conectar-o-whatsapp-por-qr-code-1', { de: '#wa-card', folga: 12, marcas: ['#wa-conectar'] });
  await p.click('#wa-conectar');
  await p.waitForSelector('#wa-qr img');
  await foto(p, 'conectar-o-whatsapp-por-qr-code-2', { de: '#wa-card', folga: 12, marcas: ['#wa-qr img'] });
  Object.assign(e.whatsapp, {
    estado: 'conectado',
    perfil_nome: 'Vila Nova Imóveis',
    numero: '5598900000101',
    uso: { frio_hoje: 14, hoje: 96, teto_dia: 800, hora: 12, teto_hora: 150 },
    aquecimento: { rotulo: 'Aquecendo (dias 8 a 14)', dias: 9, por_dia: 80 }
  });
  p = await nova();
  await p.waitForSelector('#wa-painel:not([hidden])');
  await foto(p, 'conectar-o-whatsapp-por-qr-code-3', {
    de: '#wa-card',
    folga: 12,
    marcas: [
      { em: '#wa-selo', n: 1 },
      { em: solto(p, '#wa-card .mi-opcao'), n: 2 },
      { em: '#wa-desconectar', n: 3 }
    ]
  });
  await foto(p, 'proteger-o-numero-do-whatsapp-1', {
    de: await area(p, ['#wa-card .mi-topo', '#wa-painel .mi-uso'], 14, 34, 8),
    folga: 0,
    marcas: [solto(p, '#wa-painel .mi-uso', 4)]
  });
  Object.assign(e.whatsapp, {
    pausado_ate: new Date(Date.now() + 21e5).toISOString(),
    pausa_motivo: 'Limite de mensagens da hora atingido. Os envios voltam sozinhos em seguida.'
  });
  Object.assign(e.whatsapp.uso, { hora: 150, hoje: 231 });
  p = await nova();
  await p.waitForSelector('#wa-painel .mi-faixa');
  await p.locator('#wa-card summary').click();
  await foto(p, 'proteger-o-numero-do-whatsapp-2', {
    de: '#wa-card',
    folga: 12,
    marcas: [
      { em: '#wa-painel .mi-faixa', n: 1 },
      { em: solto(p, '#wa-card details', 14), n: 2 }
    ]
  });
});
