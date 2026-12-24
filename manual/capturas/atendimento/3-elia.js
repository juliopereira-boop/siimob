// ELIA: perfil, conhecimento, fluxo, qualificação, simulação, campanhas e Google Agenda.
process.env.LANGUAGE = 'pt_BR'; // datas do navegador em português
const { palco } = require('../../ferramentas/palco');

palco('atendimento', async ({ abrir, foto: tirar, calmo, sql }) => {
  const TELA = { width: 1320, height: 860 };
  const foto = async (p, ...resto) => {
    await p.mouse.move(700, 3);
    await tirar(p, ...resto);
  };
  const { runFlow } = await import('../../../supabase/functions/elia/flow.mjs');
  const etapas = JSON.parse(
    sql(
      `select json_agg(json_build_object('id', id, 'name', name) order by position) from a1_stages where tenant_id = demo.t() and module_key = 'crm' and group_key = 'vendas'`
    )
  );
  const corretores = JSON.parse(
    sql(
      `select json_agg(json_build_object('id', id, 'name', name) order by name) from a1_partners where tenant_id = demo.t() and type = 'corretor' and is_active`
    )
  );
  const contatos = JSON.parse(
    sql(
      `select json_agg(json_build_object('id', id, 'client_name', client_name, 'client_phone', client_phone, 'consent', client_name in ('Aline Moreno', 'Breno Cavalcante')) order by client_name) from a1_cases where tenant_id = demo.t() and module_key = 'crm' and client_name in ('Aline Moreno', 'Breno Cavalcante', 'Caio Figueira', 'Elisa Rangel', 'Joana Prates')`
    )
  );
  // O servidor da ELIA de mentira: guarda o que a tela salvar e simula o fluxo com o motor de verdade.
  const E = {
    profile: {
      nome: 'ELIA',
      funcao: 'Atendente da Vila Nova Imóveis',
      tom: 'normal',
      canais: ['whatsapp'],
      followup: true,
      lembrete: '60',
      calendario: 'primary',
      comportamento:
        'Cumprimente pelo nome e faça uma pergunta por vez.\nDescubra cidade, tipo de imóvel, quartos e renda familiar.\nNão prometa aprovação de crédito nem desconto. Se pedirem desconto, diga que um corretor vai ajudar.',
      treinamentos: [
        {
          titulo: 'Horário de atendimento',
          descricao: 'Segunda a sexta, das 8h às 18h. Sábado, das 9h às 13h.',
          fotos: []
        }
      ],
      produtos: [],
      empreendimentos: [
        {
          titulo: 'Parque dos Mangues',
          descricao: '2 quartos, 48 m², 1 vaga. A partir de R$ 280 mil. Entrega prevista para 18 meses.',
          fotos: [{ name: 'planta-2-quartos.pdf', path: 'a', mime: 'application/pdf' }]
        }
      ],
      imagens: []
    },
    flow: [],
    enabled: false,
    google: false,
    googleReady: true,
    campaigns: [],
    jobs: [],
    stages: etapas,
    partners: corretores
  };
  const eventos = [];
  const amanha = sql(`select current_date + 1`);
  const funcoes = {
    'atendimento-conectores': () => ({
      ok: true,
      modelos: [
        {
          nome: 'novidade_empreendimento',
          idioma: 'pt_BR',
          status: 'APPROVED',
          suportado: true,
          variaveis: 2,
          corpo: 'Olá, {{1}}! O {{2}} liberou novas unidades. Quer receber a tabela?',
          cabecalho: '',
          rodape: ''
        }
      ]
    }),
    elia: async b => {
      if (b.action === 'load') return structuredClone(E);
      if (b.action === 'save') Object.assign(E, { profile: b.profile, enabled: b.enabled, flow: b.flow });
      if (b.action === 'upload') return { path: 'x', mime: b.mime, name: b.name };
      if (b.action === 'simulate') {
        const trace = [];
        const output = await runFlow(
          b.flow,
          { message: b.message, name: 'Lead de teste', qualification: b.qualification },
          {
            ai: async () => 'Que bom falar com você! Em qual bairro você procura e quantos quartos precisa?',
            send: v => trace.push('WhatsApp: ' + v),
            agenda: v => (trace.push('Agenda: ' + v), 'Agendamento simulado'),
            wait: (n, m) => trace.push('Aguardar ' + m + ' min'),
            handoff: v => trace.push('Atendimento humano: ' + v),
            continuar: () => trace.push('Faltam dados: continua com a ELIA na próxima mensagem do lead.'),
            roulette: () => trace.push('Distribuição pela roleta simulada; nenhum lead foi atribuído.')
          }
        );
        return { trace, output: typeof output === 'string' ? output : '' };
      }
      if (b.action === 'contacts')
        return {
          contacts: contatos.filter(c =>
            c.client_name.toLowerCase().includes(String(b.search || '').toLowerCase())
          )
        };
      if (b.action === 'consent') contatos.find(c => c.id === b.id).consent = b.granted;
      if (b.action === 'campaign')
        E.campaigns.unshift({ id: '0b0e8e0a-0000-4000-8000-000000000001', title: b.title, status: 'queued' });
      if (b.action === 'campaignStatus') E.campaigns[0].status = b.status;
      if (b.action === 'campaignJobs')
        return [
          { status: 'sent', detail: '', a1_cases: { client_name: 'Aline Moreno' } },
          { status: 'queued', detail: '', a1_cases: { client_name: 'Breno Cavalcante' } },
          { status: 'queued', detail: '', a1_cases: { client_name: 'Caio Figueira' } }
        ];
      if (b.action === 'googleEvents') return eventos;
      if (b.action === 'googleBook') {
        eventos.push(
          {
            id: 'e1',
            summary: 'Visita com Lívia Monteiro',
            start: { dateTime: amanha + 'T10:00:00-03:00' },
            htmlLink: 'https://calendar.google.com/x',
            extendedProperties: { private: { siimob: 'elia' } }
          },
          {
            id: 'e2',
            summary: 'Reunião com a construtora',
            start: { dateTime: amanha + 'T15:00:00-03:00' },
            htmlLink: 'https://calendar.google.com/y'
          }
        );
        return { hangoutLink: 'https://meet.google.com/abc-defg-hij' };
      }
      return { ok: true };
    }
  };
  const elia = (aba = '', tela = TELA) => abrir('configuracoes/elia' + aba, { tela, funcoes });
  const salvar = '[data-acao=eliaSalvar]';
  const perfil = c => `label:has(> [data-profile=${c}])`;

  // Entrada e ligar
  let p = await abrir('configuracoes/integracoes', { tela: { width: 1480, height: 860 }, funcoes });
  const entrada = p.getByText('Configurar ELIA').first();
  await entrada.scrollIntoViewIfNeeded();
  await foto(p, 'ligar-a-elia-1', { altura: 706, marcas: [entrada] });
  p = await elia();
  await foto(p, 'ligar-a-elia-2', {
    marcas: [
      { em: '[data-el-enabled]', n: 1 },
      { em: 'nav:has([data-acao=eliaAba])', n: 2 }
    ]
  });
  await foto(p, 'configurar-o-perfil-da-elia-1', {
    de: '[data-el-page]',
    folga: 20,
    marcas: [
      { em: perfil('nome'), n: 1 },
      { em: perfil('funcao'), n: 2 },
      { em: perfil('tom'), n: 3 },
      { em: perfil('responsavel'), n: 4 },
      { em: perfil('comportamento'), n: 5 }
    ]
  });

  // Conhecimento
  p = await elia('/base');
  await p.locator('.elia-records summary').nth(2).click();
  await foto(p, 'ensinar-a-elia-1', {
    marcas: [{ em: p.locator('.elia-records').nth(2).locator('summary'), n: 1 }]
  });
  const rec = p.locator('.elia-records').nth(0);
  await rec.locator('summary').click();
  await rec.locator('[data-acao=eliaAddItem]').click();
  await rec.locator('[data-field=titulo]').nth(1).fill('Documentos para a visita');
  await rec
    .locator('[data-field=descricao]')
    .nth(1)
    .fill(
      'Não precisa de documento para visitar. Para a análise de crédito: RG, CPF, comprovante de renda e de residência.'
    );
  await rec.locator('article').nth(1).scrollIntoViewIfNeeded();
  await foto(p, 'ensinar-a-elia-2', {
    de: rec.locator('article').nth(1),
    folga: 14,
    marcas: [
      { em: rec.locator('[data-field=titulo]').nth(1), n: 1 },
      { em: rec.locator('[data-field=descricao]').nth(1), n: 2 },
      { em: rec.locator('input[type=file]').nth(1), n: 3 }
    ]
  });
  await p.locator(salvar).click();
  await calmo(p, 500);

  // Fluxo
  const GRANDE = { width: 1600, height: 980 };
  p = await elia('/fluxo', GRANDE);
  const no = t => p.locator('.elia-node', { hasText: t }).first();
  // Do título ao começo do quadro: o resto do quadro é espaço livre.
  const quadro = async (alto = 190) => {
    const t = await p.locator('[data-el-page] .elia-toolbar').first().boundingBox();
    const q = await p.locator('.elia-scroll').boundingBox();
    return { x: q.x, y: t.y, width: q.width, height: q.y - t.y + alto };
  };
  await foto(p, 'montar-o-fluxo-da-elia-1', {
    altura: 640,
    marcas: [
      { em: '[data-node-type]', n: 1 },
      { em: '[data-acao=eliaAddNo]', n: 2 },
      { em: '.elia-canvas .elia-node', n: 3 }
    ]
  });
  await p.selectOption('[data-node-type]', { label: 'Verificar qualificação' });
  await p.click('[data-acao=eliaAddNo]');
  await calmo(p, 300);
  await foto(p, 'montar-o-fluxo-da-elia-2', {
    de: await quadro(),
    folga: 14,
    marcas: [no('Verificar qualificação')]
  });
  // Tira o "Encerrar fluxo", liga "Enviar WhatsApp" na qualificação e aproxima as duas.
  await no('Encerrar fluxo').click();
  await p.click('[data-acao=eliaRemoverNo]');
  await calmo(p, 300);
  await no('Enviar WhatsApp').click();
  await p.click('[data-acao=eliaLigarNo][data-key=next]');
  await calmo(p, 300);
  await p.locator('[data-acao=eliaLigarNo]').scrollIntoViewIfNeeded();
  const ligar = await p.locator('[data-acao=eliaLigarNo][data-key=next]').boundingBox();
  const area = await p.locator('.elia-scroll').boundingBox();
  await foto(p, 'montar-o-fluxo-da-elia-3', {
    de: { x: area.x, y: ligar.y - 8, width: area.width, height: 320 },
    folga: 14,
    marcas: [
      { em: '[data-acao=eliaLigarNo][data-key=next]', n: 1 },
      { em: 'label:has(> [data-node-field=next])', n: 2 }
    ]
  });
  await no('Verificar qualificação').click();
  await calmo(p, 300);
  await no('Verificar qualificação').scrollIntoViewIfNeeded();
  const c = await no('Verificar qualificação').boundingBox();
  await p.mouse.move(c.x + 60, c.y + 12);
  await p.mouse.down();
  await p.mouse.move(c.x - 175, c.y + 12, { steps: 8 });
  await p.mouse.up();
  await calmo(p, 300);
  await no('Verificar qualificação').click();
  await calmo(p, 300);
  for (const k of ['renda', 'cidade', 'tipo_imovel', 'quartos'])
    await p.check(`[data-qualification-field=${k}]`);
  await p.fill('[data-node-field=title]', 'Lead pronto?');
  await p.locator(salvar).scrollIntoViewIfNeeded();
  const campos = await p.locator('label:has(> [data-node-field=title])').boundingBox();
  const dados = await p.locator('fieldset:has([data-qualification-field])').boundingBox();
  await foto(p, 'qualificar-e-distribuir-sozinha-1', {
    de: { x: area.x, y: campos.y, width: area.width, height: dados.y + dados.height - campos.y },
    folga: 15,
    marcas: [
      { em: 'fieldset:has([data-qualification-field])', n: 1 },
      { em: 'label:has(> [data-node-field=next])', n: 2 },
      { em: 'label:has(> [data-node-field=other])', n: 3 }
    ]
  });
  await p.locator(salvar).click();
  await calmo(p, 700);
  p = await elia('/fluxo', GRANDE);
  await foto(p, 'qualificar-e-distribuir-sozinha-2', { de: await quadro(150), folga: 14 });

  // Simular
  await p.locator('summary', { hasText: 'Dados de qualificação' }).click();
  await p.fill('[data-simulation]', 'Oi, vi o anúncio e quero comprar um apartamento.');
  await p.locator('[data-simulation]').scrollIntoViewIfNeeded();
  await p.click('[data-acao=eliaSimular]');
  await calmo(p, 500);
  await p.locator('[data-trace]').scrollIntoViewIfNeeded();
  await foto(p, 'simular-o-fluxo-1', {
    marcas: [
      { em: '[data-simulation]', n: 1 },
      { em: '[data-acao=eliaSimular]', n: 2 },
      { em: '[data-trace]', n: 3 }
    ]
  });
  for (const [k, v] of Object.entries({
    renda: '7200',
    cidade: 'São Luís',
    tipo_imovel: 'Apartamento',
    quartos: '2'
  }))
    await p.fill(`[data-simulation-field=${k}]`, v);
  await p.click('[data-acao=eliaSimular]');
  await calmo(p, 500);
  await p.locator('[data-trace]').scrollIntoViewIfNeeded();
  await foto(p, 'simular-o-fluxo-2', {
    marcas: [
      { em: 'details:has([data-simulation-field]) .elia-fields', n: 1 },
      { em: '[data-trace]', n: 2 }
    ]
  });

  // Vários caminhos
  await p.evaluate(() => scrollTo(0, 0));
  const nova = async t => {
    await p.selectOption('[data-node-type]', { label: t });
    await p.click('[data-acao=eliaAddNo]');
    await calmo(p, 200);
  };
  await nova('Encaminhar para humano');
  await nova('Escolher entre vários caminhos');
  await p.fill('[data-node-field=title]', 'O que o lead quer?');
  await p.click('[data-acao=eliaAddCaminho]');
  await p.click('[data-acao=eliaAddCaminho]');
  await p.fill('[data-route-text="0"]', 'comprar');
  await p.selectOption('[data-route-next="0"]', { label: 'Lead pronto?' });
  await p.fill('[data-route-text="1"]', 'falar com atendente');
  await p.selectOption('[data-route-next="1"]', { label: 'Encaminhar para humano' });
  await p.selectOption('[data-node-field=next]', { label: 'Responder com OpenAI' });
  await p.locator(salvar).scrollIntoViewIfNeeded();
  const rotas = await p.locator('label:has(> [data-node-field=title])').boundingBox();
  const mais = await p.locator('[data-acao=eliaAddCaminho]').boundingBox();
  await foto(p, 'escolher-as-etapas-do-fluxo-1', {
    de: { x: rotas.x, y: rotas.y, width: rotas.width * 2 + 14, height: mais.y + mais.height - rotas.y },
    folga: 15,
    marcas: [
      { em: '[data-route-text="0"]', n: 1 },
      { em: '[data-route-next="0"]', n: 2 },
      { em: '[data-acao=eliaAddCaminho]', n: 3 },
      { em: 'label:has(> [data-node-field=next])', n: 4 }
    ]
  });

  // Ligar o agente
  p = await elia();
  await p.locator('[data-profile=enabled]').check();
  await p.locator(salvar).scrollIntoViewIfNeeded();
  await foto(p, 'ligar-a-elia-3', {
    marcas: [
      { em: perfil('canais'), n: 1 },
      { em: perfil('enabled'), n: 2 },
      { em: salvar, n: 3 }
    ]
  });
  await p.locator(salvar).click();
  await calmo(p, 600);
  await p.evaluate(() => scrollTo(0, 0));
  await foto(p, 'ligar-a-elia-4', { altura: 520, marcas: ['[data-el-enabled]'] });

  // Campanhas
  const autorizou = 'Autorizou por WhatsApp em 12/12, conversa com a Camila.';
  p = await elia('/campanhas', { width: 1320, height: 980 });
  await p.evaluate(t => (window.prompt = () => t), autorizou);
  await p.click('[data-acao=eliaBuscarContatos]');
  await calmo(p, 500);
  await p.locator('[data-contacts]').scrollIntoViewIfNeeded();
  await foto(p, 'registrar-consentimento-1', {
    marcas: [
      { em: '[data-search]', n: 1 },
      { em: p.locator('.elia-contact', { hasText: 'Caio Figueira' }).locator('button'), n: 2 }
    ]
  });
  await p.locator('.elia-contact', { hasText: 'Caio Figueira' }).locator('button').click();
  await calmo(p, 500);
  await foto(p, 'registrar-consentimento-2', {
    de: '[data-contacts]',
    folga: 14,
    marcas: [p.locator('.elia-contact', { hasText: 'Caio Figueira' })]
  });
  await p.fill('[data-draft=title]', 'Novas unidades do Mangues');
  await p.selectOption('[data-modelo-campanha]', { index: 1 });
  await calmo(p, 300);
  await p.fill('[data-modelo-param="0"]', '{{nome}}');
  await p.fill('[data-modelo-param="1"]', 'Parque dos Mangues');
  await p.fill(
    '[data-draft=message]',
    'Olá, {{nome}}! O Parque dos Mangues liberou novas unidades. Quer receber a tabela?'
  );
  await p.click('[data-acao=eliaBuscarContatos]');
  await calmo(p, 400);
  for (const n of ['Aline Moreno', 'Breno Cavalcante', 'Caio Figueira'])
    await p.locator('.elia-contact', { hasText: n }).locator('input').check();
  await p.locator('[data-draft=title]').scrollIntoViewIfNeeded();
  await foto(p, 'enviar-uma-campanha-1', {
    marcas: [
      { em: 'label:has(> [data-draft=title])', n: 1 },
      { em: 'label:has(> [data-modelo-campanha])', n: 2 },
      { em: 'label:has(> [data-modelo-param="1"])', n: 3 }
    ]
  });
  await p.locator('[data-acao=eliaEnfileirar]').scrollIntoViewIfNeeded();
  await foto(p, 'enviar-uma-campanha-2', {
    marcas: [
      { em: '[data-contacts]', n: 1 },
      { em: '[data-recipient-count]', n: 2 },
      { em: '[data-acao=eliaEnfileirar]', n: 3 }
    ]
  });
  await p.click('[data-acao=eliaEnfileirar]');
  await calmo(p, 800);
  await p.locator('.elia-campaign').first().scrollIntoViewIfNeeded();
  await foto(p, 'acompanhar-uma-campanha-1', {
    de: '.elia-campaign',
    folga: 40,
    marcas: [
      { em: '[data-acao=eliaVerDestinatarios]', n: 1 },
      { em: '[data-status=paused]', n: 2 },
      { em: '[data-status=cancelled]', n: 3 }
    ]
  });
  await p.click('[data-acao=eliaVerDestinatarios]');
  await calmo(p, 500);
  await p.locator('.elia-campaign').first().scrollIntoViewIfNeeded();
  await foto(p, 'acompanhar-uma-campanha-2', { de: '.elia-campaign', folga: 40 });

  // Google Agenda
  p = await elia('/agenda');
  await foto(p, 'usar-o-google-agenda-1', { marcas: ['[data-acao=eliaGoogleConectar]'] });
  E.google = true;
  p = await elia('/agenda');
  await p.fill('[data-event=title]', 'Visita com Lívia Monteiro');
  await p.fill('[data-event=start]', amanha + 'T10:00');
  await p.fill('[data-event=end]', amanha + 'T11:00');
  await foto(p, 'usar-o-google-agenda-2', {
    marcas: [
      { em: perfil('lembrete'), n: 1 },
      { em: 'label:has(> [data-event=title])', n: 2 },
      { em: 'label:has(> [data-event=start])', n: 3 },
      { em: '[data-acao=eliaGoogleAgendar]', n: 4 }
    ]
  });
  await p.click('[data-acao=eliaGoogleAgendar]');
  await calmo(p, 600);
  await p.click('[data-acao=eliaGoogleConsultar]');
  await calmo(p, 600);
  await p.locator('[data-events]').scrollIntoViewIfNeeded();
  await foto(p, 'usar-o-google-agenda-3', {
    marcas: [
      { em: '[data-acao=eliaGoogleConsultar]', n: 1 },
      { em: '[data-events]', n: 2 }
    ]
  });
});
