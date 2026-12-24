// Leads e o Editor de Workflow: o que a tela prometia e não cumpria.
//
// 1. Etapa nova nasce no funil aberto no editor (nascia num funil a mais).
// 2. Lead arquivado tem volta, e a Listagem não o conta entre os ativos.
// 3. "Agendar visita" diz onde a visita aparece, sem citar tela que o corretor
//    não tem; na agenda o local não se repete.
// 4. Quadro sem etapa leva ao editor de workflow de Leads.
// 5. Trocar o corretor leva a imobiliária vinculada a ele.
// 6. O Dashboard agrupa os motivos de perda.
// 7. As listas de Configurações aparecem onde têm lugar; as outras dizem que não.
// 8. A trava do workflow vale em Leads, e quem nunca ligou move livremente.
const { abrir, checa, resumo } = require('./comum');

const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';
const agora = new Date().toISOString();
const st = (id, group_key, name, position, extra = {}) => ({
  id,
  tenant_id: 't1',
  module_key: 'crm',
  group_key,
  name,
  color: '#6366f1',
  position,
  is_initial: false,
  is_final: false,
  selo: null,
  ...extra
});
const ETAPAS = [
  st('v1', 'vendas', 'Lead Recebido', 0, { is_initial: true }),
  st('v2', 'vendas', 'Contato ' + XSS, 1),
  st('v3', 'vendas', 'Visita', 2, { selo: 'AGENDAMENTO' }),
  st('v4', 'vendas', 'Perdido', 3, { is_final: true, selo: 'PERDIDO' }),
  st('a1', 'locacao', 'Lead de Locação', 4, { is_initial: true }),
  st('a2', 'locacao', 'Garantia', 5)
];
const lead = (id, nome, extra = {}) => ({
  id,
  tenant_id: 't1',
  module_key: 'crm',
  stage_id: 'v1',
  stage_name: 'Lead Recebido',
  stage_entered_at: agora,
  client_name: nome,
  client_phone: '98999990000',
  development: 'Residencial das Flores',
  broker_name: 'Carla Dias',
  real_estate_name: 'Imob Sol',
  payload: { crm_refs: { corretor_id: 'co1', imobiliaria_id: 'im1' } },
  created_at: agora,
  ...extra
});
const CORRETORES = [
  { id: 'co1', name: 'Carla Dias', extra: { imobiliaria_id: 'im1' } },
  { id: 'co2', name: 'Davi ' + XSS, extra: { imobiliaria_id: 'im2' } },
  { id: 'co3', name: 'Eva Autônoma', extra: {} }
];
const IMOBS = [
  { id: 'im1', name: 'Imob Sol' },
  { id: 'im2', name: 'Imob Lua ' + XSS }
];

// `cfg` é o a1_config do cliente (chave → valor). Sem a linha, não vem nada: é
// assim que o banco responde a quem nunca mexeu na opção.
function servidor({ etapas = ETAPAS, leads = [], cfg = {}, setas = [] } = {}) {
  return (url, metodo, corpo) => {
    if (url.includes('/rest/v1/a1_stages') && metodo === 'GET') return etapas;
    if (url.includes('/rest/v1/a1_stages') && metodo === 'POST')
      return [{ id: 'nova', ...JSON.parse(corpo) }];
    if (url.includes('/rest/v1/a1_stage_edges')) return setas;
    if (url.includes('/rest/v1/a1_cases') && metodo === 'GET') return leads;
    if (url.includes('/rest/v1/a1_cases') && metodo === 'PATCH') return [];
    if (url.includes('/rest/v1/a1_partners') && url.includes('type=eq.corretor')) return CORRETORES;
    if (url.includes('/rest/v1/a1_partners') && url.includes('type=eq.imobiliaria')) return IMOBS;
    if (url.includes('/rest/v1/a1_config') && metodo === 'GET') {
      const pedida = decodeURIComponent(url).match(/key=(?:eq\.([\w.]+)|in\.\(([^)]*)\))/);
      const chaves = pedida ? (pedida[1] ? [pedida[1]] : pedida[2].split(',')) : Object.keys(cfg);
      return chaves.filter(k => k in cfg).map(k => ({ key: k, value: cfg[k] }));
    }
    return undefined;
  };
}
const posts = p => p.evaluate(() => window.__POSTS.slice());
const patches = async p =>
  (await posts(p)).filter(x => x.m === 'PATCH' && /a1_cases/.test(x.url)).map(x => JSON.parse(x.body));
const semXss = async p =>
  checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);
const tostou = p => p.textContent('#toast-wrap');

(async () => {
  const todos = [];
  const abre = async (pagina, cen, extra = {}) => {
    const r = await abrir(pagina, { modulos: ['crm'], antes: servidor(cen), ...extra });
    todos.push(r.erros);
    return r;
  };

  console.log('== Workflow de Leads: a etapa nova e o funil aberto ==');
  {
    const { b, p } = await abre('thecred/workflow/crm', {});
    const nos = () => p.$$eval('.wf-node .node-name', l => l.map(x => x.textContent));
    checa(
      'com dois funis, o editor mostra qual está aberto',
      (await p.$eval('#wf-funil', e => e.selectedOptions[0]?.textContent)) === 'Vendas — Imóveis Prontos'
    );
    checa('e só as etapas dele', (await nos()).length === 4 && !(await nos()).includes('Garantia'));
    await p.selectOption('#wf-funil', 'locacao');
    checa(
      'trocar o funil troca o desenho',
      (await nos()).join('|') === 'Lead de Locação|Garantia',
      (await nos()).join('|')
    );
    await p.click('[data-acao="openNewStage"]');
    await p.fill('#ep-name', 'Vistoria');
    await p.click('[data-acao="saveStage"]');
    await p.waitForTimeout(400);
    const criada = (await posts(p)).find(x => x.m === 'POST' && /a1_stages/.test(x.url));
    const corpo = criada ? JSON.parse(criada.body) : {};
    checa(
      'a etapa nova nasce no funil aberto',
      corpo.name === 'Vistoria' && corpo.group_key === 'locacao',
      JSON.stringify(corpo)
    );
    checa('e o funil continua aberto depois de salvar', (await p.inputValue('#wf-funil')) === 'locacao');
    await semXss(p);
    await b.close();
  }
  {
    // No Repasse o group_key é a regional: nada de funil nem de valor inventado.
    const rep = ETAPAS.map(e => ({ ...e, module_key: 'repasse' }));
    const { b, p } = await abre('thecred/workflow/repasse', { etapas: rep });
    checa('no Repasse o seletor de funil não aparece', !(await p.locator('#wf-funil').isVisible()));
    checa('e o quadro mostra todas as etapas', (await p.$$('.wf-node')).length === 6);
    await p.click('[data-acao="openNewStage"]');
    await p.fill('#ep-name', 'Etapa do Repasse');
    await p.click('[data-acao="saveStage"]');
    await p.waitForTimeout(400);
    const criada = (await posts(p)).find(x => x.m === 'POST' && /a1_stages/.test(x.url));
    checa('e a etapa nova segue sem regional', !!criada && JSON.parse(criada.body).group_key === null);
    await b.close();
  }

  console.log('\n== Arquivados ==');
  {
    const leads = [
      lead('ativo', 'Joana Ativa'),
      lead('guardado', 'Zeca Guardado ' + XSS, { payload: { archived: true, qual: { tipo: 'Casa' } } })
    ];
    const { b, p } = await abre('thecred/crm/listagem', { leads });
    checa(
      'o total não conta o arquivado',
      (await p.textContent('#ll-conta')) === '1 de 1 lead(s)',
      await p.textContent('#ll-conta')
    );
    checa('e ele não aparece entre os ativos', !/Zeca/.test(await p.textContent('#ll-corpo')));
    await p.click('#ll-arquivados');
    const txt = await p.textContent('#ll-corpo');
    checa('Arquivados mostra só os arquivados', /Zeca Guardado/.test(txt) && !/Joana/.test(txt));
    checa('com a conta deles', (await p.textContent('#ll-conta')) === '1 de 1 lead(s) arquivado(s)');
    checa('e o botão vira o caminho de volta', (await p.textContent('#ll-arquivados')) === 'Ver ativos');
    await p.click('#ll-corpo tr[data-id="guardado"]');
    checa(
      'a ficha do arquivado oferece desarquivar, e não arquivar',
      (await p.locator('#ml-desarquivar').isVisible()) && !(await p.locator('#ml-arquivar').isVisible())
    );
    await p.click('#ml-desarquivar');
    await p.waitForTimeout(300);
    const pt = (await patches(p)).pop() || {};
    checa(
      'desarquivar grava só a volta, sem perder o resto do lead',
      pt.payload && pt.payload.archived === false && pt.payload.qual.tipo === 'Casa',
      JSON.stringify(pt)
    );
    checa(
      'o histórico registra',
      (await posts(p)).some(x => /a1_events/.test(x.url) && /Lead desarquivado/.test(x.body))
    );
    checa(
      'e a lista de arquivados fica vazia na hora',
      /Nenhum lead arquivado/.test(await p.textContent('#ll-corpo'))
    );
    await p.click('#ll-arquivados');
    checa('ele voltou para os ativos', (await p.textContent('#ll-conta')) === '2 de 2 lead(s)');
    await p.click('#ll-corpo tr[data-id="ativo"]');
    checa('o lead ativo abre com Arquivar', await p.locator('#ml-arquivar').isVisible());
    await p.click('#ml-arquivar');
    await p.waitForTimeout(300);
    checa(
      'arquivar tira da Listagem sem recarregar',
      (await p.textContent('#ll-conta')) === '1 de 1 lead(s)'
    );
    await semXss(p);
    await b.close();
  }

  console.log('\n== A visita ==');
  {
    const cfg = {
      crm_cad_tipos_visita: JSON.stringify([
        { id: 'tv1', name: 'Decorado ' + XSS, duracao: '45' },
        { id: 'tv2', name: 'Desligado', active: false }
      ])
    };
    const { b, p } = await abre('thecred/crm', { leads: [lead('l1', 'Joana')], cfg });
    await p.evaluate(() => window.openLead('l1'));
    await p.selectOption('#ml-stage', 'v3');
    await p.waitForTimeout(200);
    const txt = await p.textContent('#ms-body');
    checa('o texto não cita a tela Geral', !/tela Geral/.test(txt), txt);
    checa('diz de quem é a agenda e onde ver', /Carla Dias/.test(txt) && /Minha agenda/.test(txt));
    const tipos = await p.$$eval('#mv-tipo option', l => l.map(x => x.textContent));
    checa(
      'os tipos de visita ativos aparecem',
      tipos.length === 2 && /^Decorado/.test(tipos[1]),
      tipos.join('|')
    );
    await p.selectOption('#mv-tipo', { index: 1 });
    await p.fill('#mv-ini', '10:30');
    await p.dispatchEvent('#mv-ini', 'change');
    checa('a duração do tipo sugere o fim', (await p.inputValue('#mv-fim')) === '11:15');
    await p.fill('#mv-fim', '12:00');
    await p.dispatchEvent('#mv-fim', 'change');
    await p.fill('#mv-ini', '09:00');
    await p.dispatchEvent('#mv-ini', 'change');
    checa('o fim que a pessoa digitou não é trocado', (await p.inputValue('#mv-fim')) === '12:00');
    await p.fill('#mv-obs', 'Levar a tabela');
    await p.click('#ms-ok');
    await p.waitForTimeout(400);
    const rpc = (await posts(p)).find(x => /a1_crm_agendar_visita/.test(x.url));
    const obs = rpc ? JSON.parse(rpc.body).p_observacao : '';
    checa(
      'o tipo vai para a agenda junto da observação',
      /^Tipo de visita: Decorado .*\nLevar a tabela$/.test(obs),
      obs
    );
    await semXss(p);
    await b.close();
  }
  {
    const { b, p } = await abre('thecred/crm', { leads: [lead('l1', 'Joana')] });
    await p.evaluate(() => window.openLead('l1'));
    await p.selectOption('#ml-stage', 'v3');
    await p.waitForTimeout(200);
    checa(
      'sem lista de tipos, a janela é a de sempre',
      !(await p.$('#mv-tipo')) && !!(await p.$('#mv-data'))
    );
    await b.close();
  }
  {
    const hoje = new Date();
    const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    const ev = (id, local) => ({
      id,
      tipo: 'visita',
      titulo: 'Visita: ' + id,
      descricao: 'Residencial das Flores · 101\nTelefone: 98999990000',
      local,
      data: iso,
      hora_inicio: '15:00:00',
      hora_fim: null,
      caso_id: null,
      concluido_em: null
    });
    const { b, p } = await abrir('thecred/geral', {
      antes: url =>
        url.includes('/rest/v1/a1_agenda')
          ? [ev('igual', 'Residencial das Flores'), ev('outro', 'Stand')]
          : undefined
    });
    await p.click('[data-pop="agenda"]');
    await p.waitForTimeout(500);
    const txt = await p.evaluate(() => document.body.innerText);
    const vezes = (txt.match(/Visita · Residencial das Flores · 101/g) || []).length;
    checa(
      'o local igual ao empreendimento aparece uma vez só',
      vezes >= 1 && !/Residencial das Flores · Residencial/.test(txt),
      txt.slice(0, 600)
    );
    checa('o local diferente continua aparecendo', /Visita · Stand · Residencial das Flores/.test(txt));
    await b.close();
  }

  console.log('\n== Quadro sem etapa ==');
  {
    // Corretor: o banco não o deixa semear o funil, então o quadro fica vazio.
    const usuario = { id: 'co1', tenant_id: 't1', name: 'Carla Dias', role: 'partner', type: 'corretor' };
    const { b, p } = await abre('thecred/crm', { etapas: [] }, { usuario });
    const txt = await p.textContent('#kanban');
    checa(
      'o corretor é mandado ao gestor',
      /Peça ao gestor/.test(txt) && !/Configurações → Funil/.test(txt),
      txt
    );
    await b.close();
  }
  {
    const { b, p } = await abrir('thecred/crm', {
      modulos: ['crm'],
      antes: (url, metodo) =>
        url.includes('/rest/v1/a1_stages')
          ? metodo === 'GET'
            ? []
            : { __status: 403, corpo: {} }
          : undefined
    });
    checa(
      'o gestor recebe o link do editor de Leads',
      (await p.getAttribute('#kanban a', 'href')) === '/thecred/workflow/crm'
    );
    await b.close();
  }

  console.log('\n== Corretor e imobiliária na janela Novo lead ==');
  {
    const { b, p } = await abre('thecred/crm', { leads: [lead('l1', 'Joana')] });
    await p.click('[data-acao="openNewLead"]');
    await p.evaluate(() => (document.getElementById('n-extra').hidden = false));
    await p.selectOption('#n-broker', 'co2');
    checa('a imobiliária do corretor entra no lead novo', (await p.inputValue('#n-imob')) === 'im2');
    await b.close();
  }

  console.log('\n== Corretor e imobiliária na ficha ==');
  {
    const { b, p } = await abre('thecred/crm', { leads: [lead('l1', 'Joana')] });
    await p.evaluate(() => window.openLead('l1'));
    await p.selectOption('#e-broker', 'co2');
    checa('a imobiliária do corretor novo entra junto', (await p.inputValue('#e-imob')) === 'im2');
    await p.selectOption('#e-broker', 'co3');
    checa('corretor sem vínculo não mexe na imobiliária', (await p.inputValue('#e-imob')) === 'im2');
    await p.selectOption('#e-broker', 'co2');
    await p.evaluate(() => window.saveLead());
    await p.waitForTimeout(300);
    const pt = (await patches(p)).pop() || {};
    checa(
      'e as duas são gravadas, nome e vínculo',
      /^Davi/.test(pt.broker_name) &&
        /^Imob Lua/.test(pt.real_estate_name) &&
        pt.payload.crm_refs.imobiliaria_id === 'im2',
      JSON.stringify(pt)
    );
    await semXss(p);
    await b.close();
  }

  console.log('\n== Motivos de perda no Dashboard ==');
  {
    const perdido = (id, perda) =>
      lead(id, id, { stage_id: 'v4', stage_name: 'Perdido', payload: perda ? { perda } : {} });
    const leads = [
      perdido('p1', { motivo: 'Preço ' + XSS }),
      perdido('p2', { motivo: 'Preço ' + XSS }),
      perdido('p3', { motivo: null, obs: 'mudou de cidade' }),
      perdido('p4', null)
    ];
    const { b, p } = await abre('thecred/crm/dashboard', { leads });
    const txt = (await p.innerText('#dash-motivos')).replace(/\s+/g, ' ');
    checa('agrupa e conta', /Preço <img.*> 2 50%/.test(txt) && /4 lead\(s\) perdido\(s\)/.test(txt), txt);
    checa(
      'sem esconder quem não tem motivo',
      /Outro 1 25%/.test(txt) && /Sem motivo registrado 1 25%/.test(txt)
    );
    checa(
      'e o painel não diz mais que falta calcular',
      !/Motivo de perda agrupado/.test(await p.textContent('#tab-dash'))
    );
    await semXss(p);
    await b.close();
  }

  console.log('\n== Finalidades e mensagens padrão ==');
  {
    const cfg = {
      crm_cad_finalidades: JSON.stringify([{ name: 'Morar ' + XSS }, { name: 'Antiga', active: false }]),
      crm_cad_modelos_msg: JSON.stringify([
        { name: 'Boas-vindas ' + XSS, canal: 'WhatsApp', corpo: 'Olá & seja bem-vindo' },
        { name: 'Por e-mail', canal: 'E-mail', corpo: 'Prezado' }
      ])
    };
    const l = lead('l1', 'Joana', { payload: { qual: { finalidade: 'Compra' } } });
    const { b, p } = await abre('thecred/crm', { leads: [l], cfg });
    await p.evaluate(() => {
      window.__ABERTAS = [];
      window.open = u => window.__ABERTAS.push(u);
      window.openLead('l1');
    });
    await p.click('.modal-tab[data-mt="qual"]');
    const ops = await p.$$eval('#q-finalidade option', o => o.map(x => x.textContent));
    checa(
      'a ficha usa as finalidades da empresa e mantém a que o lead já tem',
      ops.length === 3 &&
        /^Morar/.test(ops[1]) &&
        ops[2] === 'Compra' &&
        (await p.inputValue('#q-finalidade')) === 'Compra',
      ops.join('|')
    );
    await p.click('#modal-lead [data-acao="waLead"]');
    const msgs = await p.$$eval('#wa-modelo option', o => o.map(x => x.textContent));
    checa(
      'o WhatsApp da ficha oferece as mensagens de WhatsApp',
      msgs.length === 2 && /^Boas-vindas/.test(msgs[1]),
      msgs.join('|')
    );
    await p.selectOption('#wa-modelo', '0');
    checa('escolher põe o texto para revisar', (await p.inputValue('#wa-texto')) === 'Olá & seja bem-vindo');
    await p.click('#ms-ok');
    await p.waitForTimeout(200);
    const abertas = await p.evaluate(() => window.__ABERTAS);
    checa(
      'e o WhatsApp abre com ele',
      abertas.length === 1 &&
        abertas[0] === 'https://wa.me/5598999990000?text=' + encodeURIComponent('Olá & seja bem-vindo'),
      abertas.join('|')
    );
    checa(
      'registrando o contato',
      (await posts(p)).some(x => /a1_events/.test(x.url) && /conversa iniciada/.test(x.body))
    );
    await semXss(p);
    await b.close();
  }
  {
    const { b, p } = await abre('thecred/crm', { leads: [lead('l1', 'Joana')] });
    await p.evaluate(() => {
      window.__ABERTAS = [];
      window.open = u => window.__ABERTAS.push(u);
      window.openLead('l1');
    });
    await p.click('#modal-lead [data-acao="waLead"]');
    checa(
      'sem mensagem cadastrada, abre direto como sempre',
      (await p.evaluate(() => window.__ABERTAS.join())) === 'https://wa.me/5598999990000'
    );
    await p.click('.modal-tab[data-mt="qual"]');
    const ops = await p.$$eval('#q-finalidade option', o => o.map(x => x.textContent).join('|'));
    checa('sem finalidade cadastrada, valem as de sempre', ops === '—|Compra|Locação|Investimento', ops);
    await b.close();
  }

  console.log('\n== O texto das listas em Configurações ==');
  {
    const { b, p } = await abre('thecred/configuracoes', {});
    const explica = await p.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('[id^="leads-cad-"]')].map(e => [
          e.id.slice('leads-cad-'.length),
          e.parentElement.querySelector('.cfg-explica')?.textContent || ''
        ])
      )
    );
    const semUso = Object.keys(explica).filter(k => /ainda não aparece na ficha do lead/.test(explica[k]));
    checa('as 14 listas têm explicação', Object.keys(explica).length === 14, Object.keys(explica).join());
    checa(
      'só as que nada lê dizem que são registro',
      semUso.sort().join() ===
        'cat_corretor,equipes,garantias,incorporadoras,pdv,portais,segmentos,sindicos,tags',
      semUso.join()
    );
    checa(
      'tipos de visita diz onde aparece',
      /agendar a visita/.test(explica.tipos_visita),
      explica.tipos_visita
    );
    await b.close();
  }

  console.log('\n== A trava do workflow em Leads ==');
  const setas = [
    { from_id: 'v1', to_id: 'v2' },
    { from_id: 'v2', to_id: 'v1' }
  ];
  const mover = (p, id, etapa) =>
    p.evaluate(
      ([i, e]) => {
        const cartao = document.querySelector(`.lead-card[data-id="${i}"]`);
        const coluna = document.querySelector(`.k-col-body[data-stage="${e}"]`);
        const dt = new DataTransfer();
        cartao.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        coluna.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      },
      [id, etapa]
    );
  {
    const { b, p } = await abre('thecred/crm', {
      leads: [lead('l1', 'Joana')],
      cfg: { wf_lock_crm: 'true' },
      setas
    });
    await mover(p, 'l1', 'v4');
    await p.waitForTimeout(300);
    checa('sem seta, o cartão não sai', (await patches(p)).length === 0);
    checa(
      'o aviso diz para onde dá para ir',
      /só é possível ir para: Contato/.test(await tostou(p)),
      await tostou(p)
    );
    checa('e nem pergunta o motivo da perda', !(await p.locator('#modal-selo').isVisible()));
    await p.evaluate(() => window.openLead('l1'));
    const ops = () => p.$$eval('#ml-stage option', o => o.map(x => x.value).join());
    checa('a ficha só oferece a etapa atual e as ligadas', (await ops()) === 'v1,v2', await ops());
    await p.selectOption('#ml-stage', 'v2');
    await p.waitForTimeout(300);
    checa(
      'com seta, move',
      (await patches(p)).some(x => x.stage_id === 'v2')
    );
    await semXss(p);
    await b.close();
  }
  for (const [rot, cfg] of [
    ['quem nunca mexeu na trava', {}],
    ['com o workflow livre', { wf_lock_crm: 'false' }],
    ['a trava do Repasse não vale em Leads:', { wf_lock_repasse: 'true' }]
  ]) {
    const { b, p } = await abre('thecred/crm', { leads: [lead('l1', 'Joana')], cfg, setas: [] });
    await mover(p, 'l1', 'v2');
    await p.waitForTimeout(300);
    checa(
      `${rot} move para qualquer etapa`,
      (await patches(p)).some(x => x.stage_id === 'v2')
    );
    await p.evaluate(() => window.openLead('l1'));
    checa('  e a ficha oferece todas', (await p.$$('#ml-stage option')).length === 4);
    await b.close();
  }

  process.exit(resumo(todos.flat()) ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
