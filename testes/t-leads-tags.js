// Leads: tags no lead e o WhatsApp dos atalhos.
//
// 1. A tag cadastrada em Configurações aparece na ficha, no lead novo, no cartão,
//    na listagem, nos filtros e no CSV. Renomeada, muda no lead; excluída, fica.
// 2. Sem tag cadastrada nada muda na tela: nem campo, nem filtro.
// 3. O botão do cartão, da listagem e das tarefas oferece as mensagens padrão,
//    como o da ficha. Antes abria a conversa sem perguntar.
const fs = require('fs');
const { abrir, checa, resumo } = require('./comum');

const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';
const agora = new Date().toISOString();
const ETAPAS = [
  {
    id: 'v1',
    tenant_id: 't1',
    module_key: 'crm',
    group_key: 'vendas',
    name: 'Lead Recebido',
    color: '#6366f1',
    position: 0,
    is_initial: true
  }
];
const lead = (id, nome, payload = {}) => ({
  id,
  tenant_id: 't1',
  module_key: 'crm',
  stage_id: 'v1',
  stage_name: 'Lead Recebido',
  client_name: nome,
  client_phone: '(98) 99999-000' + id.slice(1),
  payload,
  created_at: agora
});
const TAGS = [
  { id: 't-inv', name: 'Investidor', color: '#facc15', active: true },
  { id: 't-hos', name: 'Quente ' + XSS, color: 'red;background:url(x)', active: true },
  { id: 't-off', name: 'Desligada', color: '#000000', active: false }
];
const MENSAGENS = [{ name: 'Boas-vindas', canal: 'WhatsApp', corpo: 'Olá & bem-vindo' }];
const servidor =
  ({ leads, cfg = {} }) =>
  (url, metodo, corpo) => {
    if (url.includes('/rest/v1/a1_stages') && metodo === 'GET') return ETAPAS;
    if (url.includes('/rest/v1/a1_cases') && metodo === 'GET') return leads;
    if (url.includes('/rest/v1/a1_cases') && metodo === 'POST')
      return [{ id: 'l9', created_at: agora, ...JSON.parse(corpo) }];
    if (url.includes('/rest/v1/a1_cases') && metodo === 'PATCH') return [];
    if (url.includes('/rest/v1/a1_config') && metodo === 'GET') {
      const pedida = decodeURIComponent(url).match(/key=(?:eq\.([\w.]+)|in\.\(([^)]*)\))/);
      const chaves = pedida ? (pedida[1] ? [pedida[1]] : pedida[2].split(',')) : [];
      return chaves.filter(k => k in cfg).map(k => ({ key: k, value: JSON.stringify(cfg[k]) }));
    }
    return undefined;
  };
const gravados = async (p, m) =>
  (await p.evaluate(() => window.__POSTS.slice()))
    .filter(x => x.m === m && /a1_cases/.test(x.url))
    .map(x => JSON.parse(x.body));
const cartao = (p, id) => p.locator(`.lead-card[data-id="${id}"]`);
const semXss = async p =>
  checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);

(async () => {
  const todos = [];
  const abre = async (pagina, cen) => {
    const r = await abrir(pagina, { modulos: ['crm'], antes: servidor(cen) });
    todos.push(r.erros);
    await r.p.evaluate(() => {
      window.__ABERTAS = [];
      window.open = u => window.__ABERTAS.push(u);
    });
    return r;
  };
  const LEADS = () => [
    lead('l1', 'Joana', { tags: [{ id: 't-inv', name: 'Nome antigo' }], qual: { bairro: 'Centro' } }),
    lead('l2', 'Pedro', { tags: [{ id: 't-sumiu', name: 'Excluída ' + XSS }] }),
    lead('l3', 'Rita')
  ];

  console.log('== Tags: cartão e filtro do Andamento ==');
  {
    const { b, p } = await abre('thecred/crm', { leads: LEADS(), cfg: { crm_cad_tags: TAGS } });
    checa(
      'o cartão mostra a tag com o nome de hoje',
      (await cartao(p, 'l1').locator('.chip.tag').allTextContents()).join() === 'Investidor'
    );
    checa(
      'com a cor do cadastro',
      (await cartao(p, 'l1')
        .locator('.chip.tag i')
        .evaluate(e => e.style.background)) === 'rgb(250, 204, 21)'
    );
    checa(
      'tag excluída continua no lead',
      /^Excluída/.test(await cartao(p, 'l2').locator('.chip.tag').textContent())
    );
    checa('lead sem tag não ganha etiqueta', (await cartao(p, 'l3').locator('.chip.tag').count()) === 0);
    const ops = await p.$$eval('#lead-tag-filter option', o => o.map(x => x.value));
    checa(
      'o filtro tem as ativas e as que os leads usam, sem a desligada',
      ops.length === 4 && ops.includes('Investidor') && !ops.includes('Desligada'),
      ops.join('|')
    );
    await p.selectOption('#lead-tag-filter', 'Investidor');
    checa(
      'filtrar deixa só quem tem a tag',
      (await p.$$eval('.lead-card', l => l.map(x => x.dataset.id).join())) === 'l1'
    );

    console.log('\n== Tags: ficha ==');
    await cartao(p, 'l1').click();
    const campo = await p.$$eval('#e-tags input', l => l.map(i => `${i.dataset.nome}:${i.checked}`));
    checa(
      'a ficha oferece as ativas e marca a do lead',
      campo.length === 2 && campo[0] === 'Investidor:true' && /^Quente .*:false$/.test(campo[1]),
      campo.join('|')
    );
    checa(
      'cor inválida no cadastro não vira estilo',
      !/url/.test(await p.locator('#e-tags i').nth(1).getAttribute('style'))
    );
    await p.locator('#e-tags .tag-op').nth(1).click();
    await p.click('#modal-lead [data-acao="saveLeadRouter"]');
    await p.waitForTimeout(300);
    const [patch] = await gravados(p, 'PATCH');
    checa(
      'salvar grava as duas, com id e nome de hoje',
      JSON.stringify(patch.payload.tags) ===
        JSON.stringify([
          { id: 't-inv', name: 'Investidor' },
          { id: 't-hos', name: 'Quente ' + XSS }
        ]),
      JSON.stringify(patch.payload.tags)
    );
    checa('sem perder o resto do lead', patch.payload.qual.bairro === 'Centro');
    checa('o filtro escolhido continua', (await p.inputValue('#lead-tag-filter')) === 'Investidor');
    checa('e o cartão mostra as duas', (await cartao(p, 'l1').locator('.chip.tag').count()) === 2);
    await cartao(p, 'l1').click();
    await p.locator('#e-tags .tag-op').nth(0).click();
    await p.locator('#e-tags .tag-op').nth(1).click();
    await p.click('#modal-lead [data-acao="saveLeadRouter"]');
    await p.waitForTimeout(300);
    checa('desmarcar tudo tira as tags', (await gravados(p, 'PATCH'))[1].payload.tags.length === 0);

    console.log('\n== Tags: lead novo ==');
    await p.selectOption('#lead-tag-filter', '');
    await p.evaluate(() => window.openNewLead());
    await p.fill('#n-name', 'Nova Pessoa');
    await p.click('#n-mais');
    await p.locator('#n-tags .tag-op').nth(0).click();
    await p.click('[data-acao="createLead"]');
    await p.waitForTimeout(300);
    const [novo] = await gravados(p, 'POST');
    checa(
      'o lead nasce com a tag',
      JSON.stringify(novo.payload.tags) === '[{"id":"t-inv","name":"Investidor"}]',
      JSON.stringify(novo.payload)
    );
    await p.evaluate(() => window.openNewLead());
    checa('e a janela volta limpa', (await p.locator('#n-tags input:checked').count()) === 0);
    await semXss(p);
    await b.close();
  }

  console.log('\n== Tags: Listagem e CSV ==');
  {
    const { b, p } = await abre('thecred/crm/listagem', { leads: LEADS(), cfg: { crm_cad_tags: TAGS } });
    checa(
      'a linha mostra a tag',
      (await p.locator('#ll-corpo tr[data-id="l1"] .chip.tag').textContent()) === 'Investidor'
    );
    await p.selectOption('#ll-tag', 'Investidor');
    checa(
      'e o filtro vale',
      (await p.$$eval('#ll-corpo tbody tr', l => l.map(x => x.dataset.id).join())) === 'l1'
    );
    const [arq] = await Promise.all([p.waitForEvent('download'), p.click('[data-acao="exportarLeads"]')]);
    const linhas = fs
      .readFileSync(await arq.path(), 'utf8')
      .trim()
      .split(/\r?\n/);
    checa(
      'o CSV traz a coluna Tags',
      linhas.length === 2 && /Tags"?$/.test(linhas[0]) && /Investidor"?$/.test(linhas[1]),
      linhas.join(' / ')
    );
    await semXss(p);
    await b.close();
  }

  console.log('\n== Sem tag cadastrada, tudo como antes ==');
  {
    const { b, p } = await abre('thecred/crm', { leads: [lead('l3', 'Rita')] });
    checa('sem filtro no quadro', !(await p.isVisible('#lead-tag-filter')));
    await cartao(p, 'l3').click();
    checa('sem campo na ficha', (await p.locator('#e-tags').count()) === 0);
    await p.click('#modal-lead [data-acao="saveLeadRouter"]');
    await p.waitForTimeout(300);
    checa('e salvar não inventa tags', !('tags' in (await gravados(p, 'PATCH'))[0].payload));
    await cartao(p, 'l3').locator('.wa').click();
    checa(
      'sem mensagem cadastrada, o cartão abre direto',
      (await p.evaluate(() => window.__ABERTAS.join())) === 'https://wa.me/5598999990003'
    );
    checa(
      'sem abrir janela nenhuma',
      !(await p.isVisible('#modal-selo')) && !(await p.isVisible('#modal-lead'))
    );
    await b.close();
  }

  console.log('\n== WhatsApp nos atalhos ==');
  const hoje = new Date().toISOString().slice(0, 10);
  const comTarefa = lead('l1', 'Joana', { task: { date: hoje, desc: 'Ligar' } });
  for (const [onde, rota, botao] of [
    ['cartão', 'thecred/crm', '.lead-card[data-id="l1"] .wa'],
    ['listagem', 'thecred/crm/listagem', '#ll-corpo tr[data-id="l1"] .wa'],
    ['tarefas', 'thecred/crm', '#tab-tarefas .wa']
  ]) {
    const { b, p } = await abre(rota, {
      leads: [lead('l2', 'Pedro'), comTarefa],
      cfg: { crm_cad_modelos_msg: MENSAGENS }
    });
    if (onde === 'tarefas') await p.evaluate(() => window.switchTab('tarefas'));
    await p.click(botao);
    checa(
      `${onde}: pergunta a mensagem, com o nome do lead`,
      (await p.isVisible('#wa-modelo')) && (await p.textContent('#ms-sub')) === 'Joana'
    );
    checa(
      `${onde}: não abre a ficha nem a conversa antes de confirmar`,
      !(await p.isVisible('#modal-lead')) && (await p.evaluate(() => window.__ABERTAS.length)) === 0
    );
    await p.selectOption('#wa-modelo', '0');
    await p.click('#ms-ok');
    await p.waitForTimeout(200);
    const abertas = await p.evaluate(() => window.__ABERTAS.join());
    checa(
      `${onde}: abre a conversa do lead certo com o texto`,
      abertas === 'https://wa.me/5598999990001?text=' + encodeURIComponent('Olá & bem-vindo'),
      abertas
    );
    checa(
      `${onde}: e registra o contato no lead`,
      (await p.evaluate(() => window.__POSTS.slice())).some(
        x =>
          /a1_events/.test(x.url) && /conversa iniciada/.test(x.body) && JSON.parse(x.body).case_id === 'l1'
      )
    );
    await semXss(p);
    await b.close();
  }

  process.exit(resumo(todos.flat()) ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
