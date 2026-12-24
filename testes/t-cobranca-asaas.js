// Cobrança automática (Asaas): superadmin › Assinaturas, a faixa e o aviso que
// o gestor vê, e o pagamento na tela de login de conta bloqueada pela cobrança.
//
// O PEDIDO DO DONO
//   "vincular o siimob a uma plataforma financeira, para quem quiser pagar por
//   cartao, pix, que ele faça o controle automatico de quem nao pagar,
//   bloquear". Ligado cliente a cliente, com a data da 1ª fatura.
//
// O que este arquivo prova:
//   - a aba lista os clientes com a situação; filtro de inadimplentes; avisa
//     quando não houve conferência recente (e que ninguém é bloqueado);
//   - a ficha sugere plano + módulos licenciados; "Ligar" salva os dados e
//     chama a função cobranca com a sessão do autenticador; 1ª fatura em dia
//     29-31 é recusada antes de chamar; desligar e avulsa chamam a função;
//   - erro do Asaas aparece traduzido; régua fora de ordem não é gravada;
//   - link que não é https não vira link; nada vira HTML (XSS);
//   - cliente: com a assinatura ligada, a faixa e o aviso do alerta (com
//     "Pagar agora") substituem a tarja manual; "Ver faturas" lista as
//     faturas; parceiro não consulta; sem a função instalada, a tarja manual
//     segue como sempre;
//   - login de conta bloqueada pela cobrança: gestor vê as faturas vencidas
//     com o link; corretor só o aviso.
const { chromium } = require('playwright');
const { abrir, checa, resumo } = require('./comum');
const BASE = 'http://localhost:' + (process.env.PORTA_TESTE || 8099);
const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';
const TOKEN = 'a'.repeat(64);

const iso = d => d.toISOString().slice(0, 10);
// "Hoje" é o do Brasil, como na tela: em UTC, das 21h à meia-noite este teste já
// estaria no dia seguinte e reprovaria sozinho.
const agora = () => Date.now() - 3 * 36e5;
const proxMes = dia => {
  const h = new Date(agora());
  return iso(new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() + 1, dia)));
};
const antes = dias => iso(new Date(agora() - dias * 864e5));
const depois = dias => iso(new Date(agora() + dias * 864e5));

const LISTA = {
  config: { dias_aviso: 3, dias_alerta: 7, dias_bloqueio: 10, ultima_sincronizacao: null },
  clientes: [
    {
      tenant_id: 't1',
      nome: 'THE CRED ' + XSS,
      slug: 'thecred',
      status: 'suspended',
      plano: 'ate20',
      assinatura: {
        tenant_id: 't1',
        ativa: true,
        isento: false,
        valor: 1350,
        situacao: 'bloqueado',
        dias_atraso: 12,
        bloqueado_pela_cobranca: true,
        asaas_customer_id: 'cus_1',
        asaas_subscription_id: 'sub_1',
        primeira_fatura: '2026-10-10',
        nome: 'The Cred LTDA',
        cpf_cnpj: '12345678000190'
      },
      abertas: 1,
      valor_aberto: 1350,
      proximo_vencimento: antes(12),
      ultimo_pagamento: '2026-11-10'
    },
    {
      tenant_id: 't2',
      nome: 'Vella Imóveis',
      slug: 'vella',
      status: 'active',
      plano: 'ate20',
      cnpj: '98765432000110',
      email: 'fin@vella.com.br',
      assinatura: null,
      abertas: 0,
      valor_aberto: 0
    },
    {
      tenant_id: 't3',
      nome: 'Terras',
      slug: 'terras',
      status: 'active',
      plano: 'ate8',
      assinatura: {
        tenant_id: 't3',
        ativa: true,
        isento: false,
        valor: 800,
        situacao: 'em_dia',
        dias_atraso: 2,
        vencida_desde: antes(2)
      },
      abertas: 0,
      valor_aberto: 0
    }
  ]
};

async function abrirSuper(opc = {}) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1500, height: 1000 } });
  const erros = [];
  const rpcs = [];
  const funcoes = [];
  p.on('pageerror', e => erros.push('JS: ' + e.message));
  await p.addInitScript(t => {
    sessionStorage.setItem(
      'a1_sa_sessao',
      JSON.stringify({ token: t, expira_em: new Date(Date.now() + 3600e3).toISOString() })
    );
    window.__XSS = 0;
    window.confirm = () => true;
  }, TOKEN);
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r =>
    r.fulfill({ status: 200, contentType: 'text/css', body: '' })
  );
  await p.route(/supabase\.co/, r => {
    const url = r.request().url();
    const corpo = r.request().postData() || '';
    const json = (d, status = 200) =>
      r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(d) });
    if (/\/functions\/v1\/cobranca$/.test(url)) {
      const b = JSON.parse(corpo || '{}');
      funcoes.push({ corpo: b, sessao: r.request().headers()['x-sa-sessao'] });
      if (opc.asaasRecusa)
        return json({ erro: 'asaas', codigo: 'invalid_cpfCnpj', mensagem: 'CPF/CNPJ inválido' }, 502);
      if (b.acao === 'ligar') return json({ ok: true, assinatura: 'sub_novo', ambiente: 'sandbox' });
      if (b.acao === 'avulsa')
        return json({ ok: true, id: 'pay_av', link: 'https://www.asaas.com/i/pay_av' });
      if (b.acao === 'sincronizar') return json({ ok: true, clientes: 2, falhas: 0 });
      return json({ ok: true });
    }
    if (/sa-proxy\/status$/.test(url)) return json({ configurado: true });
    const rpc = /rpc\/(a1_[a-z_]+)/.exec(url);
    if (rpc) {
      rpcs.push({ nome: rpc[1], corpo: JSON.parse(corpo || '{}') });
      if (rpc[1] === 'a1_sa_sessao_valida') return json(true);
      if (rpc[1] === 'a1_cob_sa_lista') return json(LISTA);
      return json({});
    }
    if (/a1_cob_eventos/.test(url))
      return json([
        {
          id: 'evt_9',
          evento: 'PAYMENT_RECEIVED',
          erro: 'cliente_desconhecido ' + XSS,
          recebido_em: '2026-12-14T10:00:00Z'
        }
      ]);
    if (/a1_cob_faturas/.test(url))
      return json([
        {
          tenant_id: 't1',
          asaas_id: 'pay_1',
          vencimento: antes(12),
          valor: 1350,
          status: 'OVERDUE',
          forma: 'UNDEFINED',
          link_fatura: 'https://www.asaas.com/i/pay_1',
          avulsa: false
        },
        {
          tenant_id: 't1',
          asaas_id: 'pay_0',
          vencimento: antes(35),
          valor: 1350,
          valor_liquido: 1348.01,
          status: 'RECEIVED',
          forma: 'PIX',
          pago_em: antes(35),
          link_fatura: 'javascript:alert(1)',
          avulsa: false
        },
        {
          tenant_id: 't1',
          asaas_id: 'pay_x',
          vencimento: '2026-11-20',
          valor: 99,
          status: 'PENDING',
          descricao: 'Ajuste ' + XSS,
          avulsa: true,
          removida: true
        }
      ]);
    if (/a1_cob_historico/.test(url)) return json([{ acao: 'bloqueou', em: '2026-12-13T10:00:00Z' }]);
    if (/a1_plans/.test(url))
      return json([
        { key: 'ate20', name: 'Até 20 usuários', price_brl: 1500, max_users: 20, tabela: '2026' }
      ]);
    if (/a1_precos/.test(url))
      return json([
        { nome: 'Central de Atendimento', modulo_key: 'ATENDIMENTO', preco_brl: 690, status: 'disponivel' },
        { nome: 'Financeiro', modulo_key: 'financeiro', preco_brl: 350, status: 'em_breve' }
      ]);
    if (/a1_tenant_modules/.test(url))
      return json([
        { module_key: 'ATENDIMENTO', expires_at: null },
        { module_key: 'financeiro', expires_at: null },
        { module_key: 'COMERCIAL', expires_at: '2020-01-01T00:00:00Z' }
      ]);
    if (/a1_tenants/.test(url))
      return json(
        LISTA.clientes.map(c => ({
          id: c.tenant_id,
          name: c.nome,
          slug: c.slug,
          status: c.status,
          plan_key: c.plano,
          created_at: '2026-01-01'
        }))
      );
    return json([]);
  });
  await p.goto(BASE + '/superadmin.html', { waitUntil: 'load' });
  await p.waitForTimeout(1200);
  await p.click('.sa-tab[data-name="assinaturas"]');
  await p.waitForTimeout(700);
  return { b, p, erros, rpcs, funcoes };
}

const texto = (p, sel) => p.evaluate(s => (document.querySelector(s) || {}).textContent || '', sel);
async function abrirFicha(p, t) {
  await p.evaluate(() => {
    const d = document.getElementById('cb-ficha');
    if (d && d.open) d.close();
  });
  if (!(await p.$(`[data-acao="cbAbrir"][data-tenant="${t}"]`))) {
    await p.click('.cb-vista[data-vista="clientes"]');
    await p.waitForTimeout(200);
  }
  await p.click(`[data-acao="cbAbrir"][data-tenant="${t}"]`);
  await p.waitForTimeout(500);
}

(async () => {
  const todos = [];

  console.log('\nSuperadmin › Assinaturas');
  {
    const { b, p, erros, rpcs, funcoes } = await abrirSuper();
    // Visão geral: os números saem das assinaturas e das faturas
    const geral = await texto(p, '#cb-aba');
    checa(
      'abre na visão geral, com o título do financeiro',
      /Financeiro SIIMOB/.test(geral) && /Visão geral/.test(geral)
    );
    checa(
      'MRR soma só quem tem cobrança ligada e não isenta (1.350 + 800)',
      /R\$\s?2\.150,00/.test(geral),
      geral.slice(0, 400)
    );
    checa('em atraso mostra a fatura vencida', /Em atraso[\s\S]*R\$\s?1\.350,00/.test(geral));
    checa(
      'a receita líquida fica ao lado da MRR e soma o líquido do mês',
      /Receita recorrente[\s\S]*Receita líquida[\s\S]*caiu na conta/.test(geral)
    );
    await p.click('.cb-chip[data-acao="cbPeriodo"][data-atalho="12m"]');
    await p.waitForTimeout(250);
    const doze = await texto(p, '#cb-aba');
    checa(
      'atalho de 12 meses muda o período da receita',
      /Receita líquida · \w{3}\/\d{2} a \w{3}\/\d{2}/.test(doze),
      doze.slice(0, 600)
    );
    checa(
      'com 12 meses, a líquida soma a fatura paga no mês anterior (R$ 1.348,01)',
      /Receita líquida[^R]*R\$\s?1\.348,01/.test(doze)
    );
    await p.click('.cb-chip[data-acao="cbPeriodo"][data-atalho="personalizado"]');
    await p.waitForTimeout(200);
    const meses = await p.$$eval('#cb-p-de option', l => l.map(o => o.value));
    await p.selectOption('#cb-p-de', meses[0]);
    await p.selectOption('#cb-p-ate', meses[0]);
    await p.waitForTimeout(250);
    checa('escolher um mês só deixa o período nele', (await p.inputValue('#cb-p-ate')) === meses[0]);
    checa(
      'o período fica lembrado neste navegador',
      JSON.parse((await p.evaluate(() => localStorage.getItem('a1_sa_fin_periodo'))) || '{}').atalho ===
        'personalizado'
    );
    await p.click('.cb-chip[data-acao="cbPeriodo"][data-atalho="mes"]');
    await p.waitForTimeout(200);
    checa('quem precisa de atenção lista o bloqueado', /Precisam de atenção[\s\S]*THE CRED/.test(geral));
    checa('o gráfico tem os 12 meses', (await p.$$('#cb-graf .cb-grupo')).length === 12);
    const ultimo = await p.$('#cb-graf .cb-grupo[data-i="10"]');
    const caixa = ultimo && (await ultimo.boundingBox());
    if (caixa) await p.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
    await p.waitForTimeout(200);
    const dica = await texto(p, '#cb-tip');
    checa(
      'passar o mouse num mês mostra faturado e recebido',
      /Faturado/.test(dica) && /Recebido/.test(dica),
      dica
    );
    checa('a tabela do gráfico tem os 12 meses', (await p.$$('.cb-tabela-graf tbody tr')).length === 12);

    // Clientes
    await p.click('.cb-vista[data-vista="clientes"]');
    await p.waitForTimeout(200);
    const aba = await texto(p, '#cb-aba');
    checa('a visão de clientes lista todos', /THE CRED/.test(aba) && /Vella/.test(aba) && /Terras/.test(aba));
    checa('mostra bloqueado e sem cobrança', /Bloqueado/.test(aba) && /Sem cobrança/.test(aba));
    // Terras venceu há 2 dias; a régua bloqueia com 10: faltam 8
    checa('vencido mostra a contagem para o bloqueio', /8 dias para o bloqueio/.test(aba), aba.slice(0, 400));
    checa(
      'só quem está vencido e ainda não bloqueou tem contagem',
      (await p.$$('#cb-aba .cb-prazo')).length === 1
    );
    // Na ficha, o selo vira botão: dá para adiar o bloqueio só deste cliente
    await abrirFicha(p, 't3');
    await p.waitForTimeout(400);
    checa('na ficha a contagem é um botão', !!(await p.$('#cb-ficha .cb-prazo-btn')));
    checa('o editor começa fechado', await p.$eval('#cb-prazo-edit', e => e.hidden));
    await p.click('#cb-ficha .cb-prazo-btn');
    checa('clicar abre o campo da data do bloqueio', !(await p.$eval('#cb-prazo-edit', e => e.hidden)));
    checa(
      'o campo começa na data da régua (8 dias)',
      (await p.inputValue('#cb-bloq-data')) === depois(8),
      await p.inputValue('#cb-bloq-data')
    );
    const salvos = () => rpcs.filter(x => x.nome === 'a1_cob_sa_salvar');
    const nSalvar = salvos().length;
    await p.fill('#cb-bloq-data', antes(1));
    await p.click('[data-acao="cbPrazoSalvar"]');
    await p.waitForTimeout(300);
    checa('data passada é recusada sem gravar', salvos().length === nSalvar);

    // antecipar: amanhã (antes da régua)
    await p.fill('#cb-bloq-data', depois(1));
    await p.click('[data-acao="cbPrazoSalvar"]');
    await p.waitForTimeout(600);
    let ult = salvos().pop();
    checa(
      'antecipar grava a data marcada, só nesse cliente',
      ult &&
        ult.corpo.p_tenant === 't3' &&
        ult.corpo.p.bloquear_em === depois(1) &&
        Object.keys(ult.corpo.p).length === 1,
      JSON.stringify(ult && ult.corpo)
    );

    // hoje: confirma e grava hoje (o banco bloqueia na hora)
    await abrirFicha(p, 't3');
    await p.waitForTimeout(400);
    await p.click('#cb-ficha .cb-prazo-btn');
    await p.fill('#cb-bloq-data', depois(0));
    await p.click('[data-acao="cbPrazoSalvar"]');
    await p.waitForTimeout(600);
    ult = salvos().pop();
    checa(
      'bloquear hoje grava a data de hoje',
      ult && ult.corpo.p.bloquear_em === depois(0),
      JSON.stringify(ult && ult.corpo)
    );

    // adiar: depois da régua
    await abrirFicha(p, 't3');
    await p.waitForTimeout(400);
    await p.click('#cb-ficha .cb-prazo-btn');
    await p.fill('#cb-bloq-data', depois(15));
    await p.click('[data-acao="cbPrazoSalvar"]');
    await p.waitForTimeout(600);
    ult = salvos().pop();
    checa(
      'adiar também grava a data marcada',
      ult && ult.corpo.p.bloquear_em === depois(15),
      JSON.stringify(ult && ult.corpo)
    );

    // a própria data da régua não marca nada (a régua decide)
    await abrirFicha(p, 't3');
    await p.waitForTimeout(400);
    await p.click('#cb-ficha .cb-prazo-btn');
    await p.fill('#cb-bloq-data', depois(8));
    await p.click('[data-acao="cbPrazoSalvar"]');
    await p.waitForTimeout(600);
    ult = salvos().pop();
    checa(
      'escolher a data da régua limpa a data marcada',
      ult && ult.corpo.p.bloquear_em === null,
      JSON.stringify(ult && ult.corpo)
    );
    await p.evaluate(() => {
      const d = document.getElementById('cb-ficha');
      if (d && d.open) d.close();
    });

    const clientesSa = await p.evaluate(() => document.getElementById('tenant-tbody').textContent);
    checa(
      'a lista de Clientes do superadmin também mostra a contagem',
      /Terras[^]*8 dias para o bloqueio/.test(clientesSa) &&
        (clientesSa.match(/para o bloqueio/g) || []).length === 1,
      clientesSa.slice(0, 300)
    );
    await p.click('.cb-chip[data-filtro="inadimplentes"]');
    await p.waitForTimeout(200);
    const inad = await p.$$eval('#cb-aba tbody tr', l => l.length);
    checa('filtro de inadimplentes mostra só o bloqueado', inad === 1, String(inad));
    await p.click('.cb-chip[data-filtro="todos"]');
    await p.waitForTimeout(150);
    await p.fill('#cb-busca', 'vel');
    await p.waitForTimeout(200);
    checa('a busca filtra pelo nome', (await p.$$eval('#cb-aba tbody tr', l => l.length)) === 1);
    await p.fill('#cb-busca', '');
    await p.waitForTimeout(200);

    // Faturas
    await p.click('.cb-vista[data-vista="faturas"]');
    await p.waitForTimeout(200);
    checa(
      'o extrato soma pagas e vencidas',
      /Pagas R\$\s?1\.350,00/.test(await texto(p, '.cb-totais')) &&
        /Vencidas R\$\s?1\.350,00/.test(await texto(p, '.cb-totais'))
    );
    await p.selectOption('#cb-f-sit', 'vencida');
    await p.waitForTimeout(200);
    checa(
      'filtro de situação mostra só a vencida',
      (await p.$$eval('#cb-aba tbody tr', l => l.length)) === 1
    );
    const [baixado] = await Promise.all([p.waitForEvent('download'), p.click('[data-acao="cbCsv"]')]);
    checa(
      'baixa o CSV do filtro',
      /^siimob-faturas-\d{4}-\d{2}-\d{2}\.csv$/.test(baixado.suggestedFilename())
    );

    // Régua e Asaas
    await p.click('.cb-vista[data-vista="regua"]');
    await p.waitForTimeout(200);
    const regua = await texto(p, '#cb-aba');
    checa(
      'sem conferência recente, diz que ninguém é bloqueado',
      /ninguém é bloqueado/.test(regua) && /nunca/.test(regua)
    );
    checa('mostra os avisos do Asaas que chegaram com erro', /1 aviso\(s\) do Asaas com erro/.test(regua));
    await p.click('.cb-vista[data-vista="clientes"]');
    await p.waitForTimeout(200);

    // Ficha de quem ainda não tem cobrança: valor sugerido e ligar
    await abrirFicha(p, 't2');
    await p.waitForTimeout(500);
    const ficha = await texto(p, '#cb-ficha');
    checa(
      'sugere plano + módulo licenciado disponível (sem o "em breve" e sem licença vencida)',
      /Pela tabela de preços\s*R\$\s?2\.190,00/.test(ficha) && !/Financeiro/.test(ficha),
      ficha.slice(0, 300)
    );
    checa('preenche com o CNPJ e o e-mail do cadastro', (await p.inputValue('#cb-doc')) === '98765432000110');
    await p.click('[data-acao="cbUsarSugerido"]');
    checa('"Usar este valor" copia o sugerido', (await p.inputValue('#cb-valor')) === '2190');

    await p.fill('#cb-primeira', proxMes(30));
    await p.click('[data-acao="cbLigar"]');
    await p.waitForTimeout(400);
    checa('1ª fatura no dia 30 é recusada antes de chamar o Asaas', funcoes.length === 0);

    await p.fill('#cb-valor', '1.950,50');
    await p.fill('#cb-primeira', proxMes(10));
    await p.click('[data-acao="cbLigar"]');
    await p.waitForTimeout(800);
    const salvo = rpcs.filter(x => x.nome === 'a1_cob_sa_salvar').pop();
    checa(
      'ligar salva os dados antes (valor, 1ª fatura e dia)',
      salvo &&
        salvo.corpo.p_tenant === 't2' &&
        salvo.corpo.p.valor === '1950.5' &&
        salvo.corpo.p.primeira_fatura === proxMes(10) &&
        salvo.corpo.p.dia_vencimento === 10,
      JSON.stringify(salvo && salvo.corpo)
    );
    const lig = funcoes.find(f => f.corpo.acao === 'ligar');
    checa(
      'e chama a função cobranca com a sessão do autenticador',
      lig && lig.corpo.tenant === 't2' && lig.sessao === TOKEN
    );
    checa('avisa que foi no sandbox', /SANDBOX/.test(await p.evaluate(() => document.body.innerText)));

    // Ficha de quem está bloqueado
    await abrirFicha(p, 't1');
    await p.waitForTimeout(500);
    const f1 = await p.innerHTML('#cb-ficha');
    checa('faturas: link https vira link', /href="https:\/\/www\.asaas\.com\/i\/pay_1"/.test(f1));
    checa('link que não é https não vira link', !/javascript:/.test(f1));
    checa('fatura removida aparece apagada', /cb-removida/.test(f1));
    checa('ligada: o botão é desligar', /Desligar cobrança/.test(f1) && !/Ligar cobrança no Asaas/.test(f1));

    // Mudar o próximo vencimento (cobrança ligada)
    checa('ligada: tem o campo de mudar o vencimento', !!(await p.$('#cb-novo-venc')));
    const nFun = funcoes.length;
    await p.fill('#cb-novo-venc', proxMes(30));
    await p.click('[data-acao="cbSalvar"]');
    await p.waitForTimeout(400);
    checa('vencimento no dia 30 é recusado antes de chamar o Asaas', funcoes.length === nFun);
    await p.fill('#cb-novo-venc', proxMes(15));
    p.once('dialog', d => d.accept());
    await p.click('[data-acao="cbSalvar"]');
    await p.waitForTimeout(800);
    const at = funcoes.filter(f => f.corpo.acao === 'atualizar').pop();
    checa(
      'manda o próximo vencimento para a função',
      at && at.corpo.tenant === 't1' && at.corpo.proximo_vencimento === proxMes(15),
      JSON.stringify(at && at.corpo)
    );
    const sv = rpcs.filter(x => x.nome === 'a1_cob_sa_salvar').pop();
    checa(
      'depois do Asaas aceitar, grava o dia 15 aqui',
      sv && sv.corpo.p.dia_vencimento === 15 && !('primeira_fatura' in sv.corpo.p),
      JSON.stringify(sv && sv.corpo)
    );
    await abrirFicha(p, 't1');
    await p.waitForTimeout(400);

    await p.fill('#cb-av-valor', '500');
    await p.fill('#cb-av-venc', proxMes(5));
    await p.fill('#cb-av-desc', 'Implantação');
    await p.click('[data-acao="cbAvulsa"]');
    await p.waitForTimeout(600);
    const av = funcoes.find(f => f.corpo.acao === 'avulsa');
    checa(
      'avulsa vai com valor numérico e descrição',
      av && av.corpo.valor === 500 && av.corpo.descricao === 'Implantação'
    );

    await abrirFicha(p, 't1');
    await p.waitForTimeout(400);
    await p.click('[data-acao="cbDesligar"]');
    await p.waitForTimeout(600);
    checa(
      'desligar chama a função',
      funcoes.some(f => f.corpo.acao === 'desligar' && f.corpo.tenant === 't1')
    );

    await abrirFicha(p, 't1');
    await p.waitForTimeout(400);
    await p.fill('#cb-carencia', proxMes(3));
    await p.click('[data-acao="cbPrazo"]');
    await p.waitForTimeout(400);
    const pr = rpcs.filter(x => x.nome === 'a1_cob_sa_salvar').pop();
    checa(
      'prazo extra grava só a carência',
      pr && pr.corpo.p.carencia_ate === proxMes(3) && Object.keys(pr.corpo.p).length === 1
    );
    await p.evaluate(() => {
      const d = document.getElementById('cb-ficha');
      if (d && d.open) d.close();
    });

    // Régua
    await p.click('.cb-vista[data-vista="regua"]');
    await p.waitForTimeout(200);
    await p.fill('#cb-d-aviso', '9');
    await p.fill('#cb-d-alerta', '2');
    await p.click('[data-acao="cbSalvarRegua"]');
    await p.waitForTimeout(300);
    checa('régua fora de ordem não é gravada', !rpcs.some(x => x.nome === 'a1_cob_config_salvar'));
    await p.fill('#cb-d-aviso', '2');
    await p.fill('#cb-d-alerta', '5');
    await p.fill('#cb-d-bloqueio', '15');
    await p.click('[data-acao="cbSalvarRegua"]');
    await p.waitForTimeout(400);
    const rg = rpcs.find(x => x.nome === 'a1_cob_config_salvar');
    checa('régua certa é gravada', rg && rg.corpo.p.dias_aviso === 2 && rg.corpo.p.dias_bloqueio === 15);

    await p.click('[data-acao="cbConferirTodos"]');
    await p.waitForTimeout(400);
    checa(
      'conferir agora chama a função',
      funcoes.some(f => f.corpo.acao === 'sincronizar' && !f.corpo.tenant)
    );

    checa('nada vira HTML (XSS)', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  }

  console.log('\nSuperadmin: erro do Asaas');
  {
    const { b, p, erros } = await abrirSuper({ asaasRecusa: true });
    await abrirFicha(p, 't2');
    await p.waitForTimeout(500);
    await p.fill('#cb-valor', '900');
    await p.fill('#cb-primeira', proxMes(10));
    await p.click('[data-acao="cbLigar"]');
    await p.waitForTimeout(800);
    checa(
      'o erro do Asaas aparece traduzido',
      /O Asaas recusou: CPF\/CNPJ inválido/.test(await p.evaluate(() => document.body.innerText))
    );
    todos.push(...erros);
    await b.close();
  }

  // ── Cliente: faixa, aviso do alerta e faturas ─────────────────────────────
  const MINHA = {
    visivel: true,
    isento: false,
    situacao: 'alerta',
    dias_atraso: 8,
    dias_para_bloqueio: 2,
    vencida_desde: antes(8),
    valor: 1350,
    dia_vencimento: 10,
    faturas: [
      {
        vencimento: antes(8),
        valor: 1350,
        situacao: 'vencida',
        link: 'https://www.asaas.com/i/pay_1',
        avulsa: false
      },
      { vencimento: '2026-11-10', valor: 1350, situacao: 'paga', pago_em: '2026-11-10', avulsa: false },
      {
        vencimento: antes(3),
        valor: 50,
        situacao: 'vencida',
        link: 'javascript:alert(1)',
        avulsa: true,
        descricao: 'Ajuste ' + XSS
      }
    ]
  };
  const billingAtrasado = {
    due_day: 1,
    paid: { [antes(40).slice(0, 7)]: { atraso: true, desde: antes(40) } }
  };
  const cenarioCliente = (minha, chamadas) => (url, metodo) => {
    if (/rpc\/a1_cob_minha/.test(url)) {
      chamadas.push(url);
      return minha;
    }
    if (/a1_config\?key=eq\.billing/.test(url)) return [{ value: JSON.stringify(billingAtrasado) }];
    return undefined;
  };

  console.log('\nCliente com a cobrança no Asaas (alerta)');
  {
    const chamadas = [];
    const { b, p, erros } = await abrir('repasse.html', { antes: cenarioCliente(MINHA, chamadas) });
    await p.waitForTimeout(600);
    const faixa = await texto(p, '#a1-cobranca');
    checa(
      'a faixa diz há quantos dias e quando suspende',
      /vencida há 8 dias/.test(faixa) && /2 dias/.test(faixa),
      faixa
    );
    checa('a tarja manual não aparece junto', !/Evite a suspensão/.test(faixa));
    checa(
      'o aviso do meio da tela abre no alerta',
      await p.evaluate(() => {
        const d = document.getElementById('a1-cob-alerta');
        return !!d && d.open && /suspenso em 2 dias/.test(d.textContent);
      })
    );
    checa(
      '"Pagar agora" leva à fatura vencida mais antiga',
      (await p.getAttribute('#a1-cob-alerta a.a1-cob-pri', 'href')) === 'https://www.asaas.com/i/pay_1'
    );
    await p.click('#a1-cob-alerta [data-cob-fechar].a1-cob-sec');
    await p.waitForTimeout(200);
    checa('"Continuar" fecha o aviso', !(await p.evaluate(() => !!document.getElementById('a1-cob-alerta'))));
    await p.click('#a1-cob-ver');
    await p.waitForTimeout(300);
    const lista = await p.innerHTML('#a1-cob-assinatura');
    checa(
      '"Ver faturas" lista as faturas com o botão de pagar',
      /Pagar/.test(lista) && /Paga/.test(lista) && /Vencida/.test(lista)
    );
    checa('link que não é https não vira botão', !/javascript:/.test(lista));
    checa('nada vira HTML (XSS)', (await p.evaluate(() => window.__XSS)) === 0);
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(1800);
    checa(
      'o aviso do meio da tela aparece uma vez por sessão',
      !(await p.evaluate(() => !!document.getElementById('a1-cob-alerta'))) && !!(await p.$('#a1-cobranca'))
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\nCliente: em dia, parceiro e sem a função instalada');
  {
    const chamadas = [];
    const { b, p, erros } = await abrir('repasse.html', {
      antes: cenarioCliente({ ...MINHA, situacao: 'em_dia', dias_atraso: 0 }, chamadas)
    });
    checa('em dia: sem faixa', !(await p.$('#a1-cobranca')));
    todos.push(...erros);
    await b.close();
  }
  {
    const chamadas = [];
    const { b, erros } = await abrir('repasse.html', {
      usuario: { id: 'p1', tenant_id: 't1', name: 'Corretor', role: 'partner' },
      antes: cenarioCliente(MINHA, chamadas)
    });
    checa('parceiro nem consulta a assinatura', chamadas.length === 0);
    todos.push(...erros);
    await b.close();
  }
  {
    const chamadas = [];
    const { b, p, erros } = await abrir('repasse.html', {
      antes: cenarioCliente({ __status: 404, corpo: { message: 'not found' } }, chamadas)
    });
    checa(
      'sem a função no banco, a tarja manual continua como sempre',
      /Evite a suspensão/.test(await texto(p, '#a1-cobranca'))
    );
    // O 404 é o próprio cenário (função ainda não instalada), não um defeito.
    todos.push(...erros.filter(e => !/status of 404/.test(e)));
    await b.close();
  }

  // ── Login de conta bloqueada pela cobrança ────────────────────────────────
  console.log('\nLogin de conta bloqueada pela cobrança');
  for (const papel of ['owner', 'partner']) {
    const b = await chromium.launch();
    const p = await b.newPage({ viewport: { width: 1366, height: 860 } });
    const erros = [];
    p.on('pageerror', e => erros.push('JS: ' + e.message));
    await p.addInitScript(() => (window.__XSS = 0));
    await p.route(/fonts\.(googleapis|gstatic)\.com/, r =>
      r.fulfill({ status: 200, contentType: 'text/css', body: '' })
    );
    const pedidos = [];
    await p.route(/supabase\.co/, r => {
      const url = r.request().url();
      const json = d => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
      if (/rpc\/a1_public_tenant_info/.test(url)) return json({ modules: ['repasse'] });
      if (/rpc\/a1_(partner_)?login/.test(url)) return json({ error: 'tenant_suspended' });
      if (/rpc\/a1_cob_pagar_bloqueado/.test(url)) {
        pedidos.push(JSON.parse(r.request().postData() || '{}'));
        return json(
          papel === 'owner'
            ? {
                motivo: 'cobranca',
                gestor: true,
                dias_atraso: 12,
                faturas: [
                  {
                    vencimento: antes(12),
                    valor: 1350,
                    descricao: 'Mensalidade ' + XSS,
                    link: 'https://www.asaas.com/i/pay_1'
                  },
                  { vencimento: antes(5), valor: 10, link: 'javascript:alert(1)' }
                ]
              }
            : { motivo: 'cobranca', gestor: false }
        );
      }
      return json([]);
    });
    await p.goto(BASE + '/login', { waitUntil: 'load' });
    await p.fill('#en-empresa', 'thecred');
    await p.click('#en-btn-empresa');
    await p.waitForTimeout(500);
    await p
      .click(`.en-perfil[data-key="${papel === 'owner' ? 'gestor' : 'despachante'}"]`)
      .catch(() => p.click('.en-perfil >> nth=1'));
    await p.fill('#en-cpf', '99999999999');
    await p.fill('#en-senha', 'certa');
    await p.click('#en-btn-entrar');
    await p.waitForTimeout(800);
    const erro = await texto(p, '#en-erro-senha');
    if (papel === 'owner') {
      checa(
        'gestor: confere com o mesmo CPF e senha',
        pedidos[0] && pedidos[0].p_cpf === '99999999999' && pedidos[0].p_password === 'certa'
      );
      checa(
        'gestor: explica que pagar libera sozinho',
        /fatura em aberto/.test(erro) && /volta sozinho/.test(erro)
      );
      const box = await p.innerHTML('#a1-cob-pagar').catch(() => '');
      checa(
        'gestor: vê a fatura vencida com o botão Pagar',
        /href="https:\/\/www\.asaas\.com\/i\/pay_1"/.test(box) && /Pagar/.test(box)
      );
      checa('gestor: link que não é https não vira botão', !/javascript:/.test(box));
      checa('nada vira HTML (XSS)', (await p.evaluate(() => window.__XSS)) === 0);
    } else {
      checa('parceiro: só o aviso para falar com o responsável', /Avise o responsável/.test(erro));
      checa('parceiro: nenhuma fatura na tela', !(await p.$('#a1-cob-pagar')));
    }
    todos.push(...erros);
    await b.close();
  }

  console.log('\n== Cada aba do superadmin tem endereço ==');
  {
    const { b, p, erros } = await abrirSuper();
    const caminho = () => new URL(p.url()).pathname;
    const visivel = id => p.evaluate(i => document.getElementById(i).getClientRects().length > 0, id);
    checa('Financeiro em /superadmin/financeiro', caminho() === '/superadmin/financeiro', caminho());
    await p.click('.cb-vista[data-vista="faturas"]');
    checa('Faturas é uma tela dentro dele', caminho() === '/superadmin/financeiro/faturas', caminho());
    await p.reload({ waitUntil: 'load' });
    await p.waitForSelector('.cb-vista.on[data-vista="faturas"]', { timeout: 5000 }).catch(() => {});
    checa(
      'recarregar fica em Faturas',
      (await visivel('satab-assinaturas')) &&
        !(await visivel('satab-clientes')) &&
        (await p.$$('.cb-vista.on[data-vista="faturas"]')).length === 1 &&
        caminho() === '/superadmin/financeiro/faturas'
    );
    await p.click('.sa-tab[data-name="site"]');
    await p.click('.st-seg [data-v="blog"]');
    checa('o Blog em /superadmin/site/blog', caminho() === '/superadmin/site/blog', caminho());
    await p.goBack();
    await p.goBack();
    await p.waitForTimeout(300);
    checa('voltar anda pelas telas', await visivel('satab-assinaturas'), caminho());
    await p.click('.sa-tab[data-name="clientes"]');
    checa('Clientes é a entrada', caminho() === '/superadmin', caminho());
    const url = new URL('/superadmin/nao-existe', p.url()).href;
    await p.goto(url, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    checa(
      'aba que não existe cai em Clientes',
      (await visivel('satab-clientes')) && caminho() === '/superadmin'
    );
    todos.push(...erros);
    await b.close();
  }

  process.exit(resumo(todos) ? 1 : 0);
})();
