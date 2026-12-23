// Prazo do primeiro atendimento: roleta, Central e funil de Leads.
//
// O QUE ESTE ARQUIVO PROVA
// 1. Banco sem o SQL (404): nada aparece, nada quebra, e a tela não insiste.
// 2. Configurações: nasce desligado; a frase diz o que vai acontecer; salva os
//    campos certos; horário inválido não sai da tela.
// 3. Central, corretor: vê quanto falta, registra ligação, o relógio some, e o
//    lead que passou para outro sai da tela com aviso.
// 4. Central, gestor: vê os vencidos.
// 5. Funil: o cartão mostra o prazo; lead antigo que chega pelo repasse aparece
//    sem recarregar, e o perdido sai.
// 6. Dashboard do gestor: tabela por corretor. Corretor não pede o resumo.
// 7. Nome com HTML não executa.
const { abrir, checa, resumo } = require('./comum');

const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';
const em = min => new Date(Date.now() + min * 60000).toISOString();
const ANA = {
  id: 'p1',
  partner_id: 'p1',
  tenant_id: 't1',
  name: 'Ana Corretora',
  role: 'partner',
  type: 'corretor'
};
const COM = { modulos: ['crm', 'ATENDIMENTO'] };

const conversa = (n, extra = {}) => ({
  id: 'at' + n,
  case_id: 'c' + n,
  canal: 'meta',
  status: 'distribuida',
  pendente: false,
  corretor_nome: 'Ana Corretora',
  resultado: 'qualificado',
  ultima_em: em(-n),
  ultima_previa: 'Lead distribuído',
  versao: 2,
  criado_em: em(-60),
  ...extra
});
const lead = (n, extra = {}) => ({
  id: 'c' + n,
  tenant_id: 't1',
  module_key: 'crm',
  client_name: `Lead ${n} ` + XSS,
  client_phone: '9899999000' + n,
  stage_id: 'crm-a',
  stage_name: 'Em atendimento',
  broker_name: 'Ana Corretora',
  payload: {},
  created_at: em(-60 * 24 * 40),
  ...extra
});
const prazo = (n, falta, extra = {}) => ({
  atendimento_id: 'at' + n,
  case_id: 'c' + n,
  corretor_nome: 'Ana Corretora',
  conta_de: em(falta - 30),
  prazo_em: em(falta),
  estado: 'esperando',
  ordem: 1,
  ...extra
});

function rotas(est) {
  est.pedidos = { prazos: 0, resumo: 0, rpc: [] };
  return (url, metodo, corpo) => {
    if (url.includes('/rest/v1/a1_lead_distribuicoes')) {
      est.pedidos.prazos++;
      return est.semTabela ? { __status: 404, corpo: { code: 'PGRST205' } } : est.prazos;
    }
    if (url.includes('/rpc/a1_lead_prazo_resumo')) {
      est.pedidos.resumo++;
      return est.resumo || { __status: 404, corpo: { code: 'PGRST202' } };
    }
    if (url.includes('/rpc/a1_atend_registrar_contato')) {
      const b = JSON.parse(corpo || '{}');
      est.pedidos.rpc.push(b);
      est.prazos = est.prazos.filter(d => d.atendimento_id !== b.p_atendimento);
      return { ok: true };
    }
    if (url.includes('/rest/v1/a1_atendimentos')) return est.conversas;
    if (url.includes('/rest/v1/a1_atendimento_mensagens')) return [];
    if (url.includes('/rpc/a1_roleta_proximo_nome')) return null;
    if (url.includes('/rest/v1/a1_stages') && url.includes('module_key=eq.crm'))
      return [
        {
          id: 'crm-a',
          module_key: 'crm',
          group_key: 'vendas',
          name: 'Em atendimento',
          position: 1,
          is_initial: true,
          selo: 'EM_ATENDIMENTO'
        }
      ];
    if (url.includes('/rest/v1/a1_cases') && metodo === 'GET') {
      if (url.includes('id=in.')) {
        const ids = decodeURIComponent(url)
          .match(/id=in\.\(([^)]*)\)/)[1]
          .split(',');
        return est.leads.filter(l => ids.includes(l.id));
      }
      // A busca ao vivo só pega recém-criado: lead antigo não vem por ela.
      if (url.includes('created_at=gte')) return [];
      return est.leads;
    }
    return undefined;
  };
}

(async () => {
  const todos = [];
  const fim = async (b, p, erros) => {
    checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS || 0)) === 0);
    await b.close();
    todos.push(...erros);
  };

  console.log('== Banco ainda sem o SQL ==');
  {
    const est = { semTabela: true, conversas: [conversa(1)], leads: [lead(1)], prazos: [] };
    const { b, p, erros } = await abrir('thecred/atendimento', { ...COM, antes: rotas(est), usuario: ANA });
    checa('a Central abre com as conversas', (await p.$$('#at-itens .at-item')).length === 1);
    checa('sem prazo nem aviso', !(await p.$('.sb-prazo')) && (await p.$eval('#at-prazo', e => e.hidden)));
    await p.click('.at-item[data-id="at1"]');
    await p.waitForTimeout(8500);
    checa('e não insiste numa tabela que não existe', est.pedidos.prazos === 1, String(est.pedidos.prazos));
    await fim(
      b,
      p,
      erros.filter(e => !/404/.test(e))
    );
  }
  {
    const { b, p } = await abrir('thecred/configuracoes', {
      ...COM,
      antes: url => {
        if (url.includes('/rest/v1/a1_partners') && url.includes('is_active,approved'))
          return [{ id: 'p1', name: 'Ana' }];
        if (url.includes('/rest/v1/a1_lead_roleta')) return [{ participantes: ['p1'] }];
        if (url.includes('/rest/v1/a1_lead_prazo')) return { __status: 404, corpo: {} };
        return undefined;
      }
    });
    await p.click('#cfg-card-roleta');
    await p.waitForTimeout(500);
    checa(
      'em Configurações a roleta aparece e o cartão do prazo não',
      !!(await p.$('#roleta-corpo .roleta-card')) && !(await p.$('.prazo-card'))
    );
    await b.close();
  }

  console.log('\n== Configurações ==');
  {
    const salvos = [];
    const { b, p, erros } = await abrir('thecred/configuracoes', {
      ...COM,
      antes: (url, metodo, corpo) => {
        if (url.includes('/rest/v1/a1_partners') && url.includes('is_active,approved'))
          return [
            { id: 'p1', name: 'Ana ' + XSS, is_active: true, approved: true },
            { id: 'p2', name: 'Bruno', is_active: true, approved: true }
          ];
        if (url.includes('/rest/v1/a1_lead_roleta')) return [{ participantes: ['p1'] }];
        if (url.includes('/rpc/a1_roleta_proximo_nome')) return null;
        if (url.includes('/rest/v1/a1_lead_prazo')) return [];
        if (url.includes('/rpc/a1_lead_prazo_salvar')) {
          salvos.push(JSON.parse(corpo));
          return { ok: true };
        }
        return undefined;
      }
    });
    await p.click('#cfg-card-roleta');
    await p.waitForTimeout(500);
    checa(
      'nasce desligado, sem campos e sem nada para salvar',
      !(await p.isChecked('#prazo-ligado')) &&
        !(await p.$('#prazo-min')) &&
        (await p.isDisabled('[data-acao="prazoSalvar"]'))
    );
    await p.check('#prazo-ligado');
    checa(
      'ligar explica o que acontece com o lead',
      /em 30 min passa para o próximo da roleta, até 3 vezes/.test(await p.textContent('.prazo-frase')),
      await p.textContent('.prazo-frase')
    );
    checa(
      'e avisa que com um corretor só não há para quem passar',
      /menos de dois corretores/.test(await p.textContent('.prazo-card'))
    );
    await p.selectOption('#prazo-min', '60');
    await p.check('#prazo-horario');
    await p.fill('#prazo-ini', '18:00');
    await p.dispatchEvent('#prazo-ini', 'change');
    await p.click('[data-acao="prazoSalvar"]');
    checa(
      'horário que termina antes de começar não sai da tela',
      !salvos.length && /pelo menos uma hora/.test(await p.textContent('#prazo-msg'))
    );
    await p.fill('#prazo-ini', '09:00');
    await p.dispatchEvent('#prazo-ini', 'change');
    await p.check('#prazo-dia-6');
    if (process.env.FOTOS)
      await p.screenshot({ path: process.env.FOTOS + '/prazo-config.png', fullPage: true });
    await p.click('[data-acao="prazoSalvar"]');
    await p.waitForTimeout(300);
    const s = salvos[0] || {};
    checa(
      'salva prazo, repasse, dias e horário',
      s.p_ligado === true &&
        s.p_minutos === 60 &&
        s.p_repassar === true &&
        s.p_max_repasses === 3 &&
        String(s.p_dias) === '1,2,3,4,5,6' &&
        s.p_inicio === '09:00' &&
        s.p_fim === '18:00' &&
        !!s.p_fuso,
      JSON.stringify(s)
    );
    await p.check('#prazo-rep-nao');
    checa(
      '"Só avisar" tira o limite de vezes e diz que o lead fica',
      !(await p.$('#prazo-max')) && /continua com ele/.test(await p.textContent('.prazo-frase'))
    );
    await p.uncheck('#prazo-horario');
    await p.click('[data-acao="prazoSalvar"]');
    await p.waitForTimeout(300);
    checa(
      'sem horário, manda os três campos vazios',
      salvos[1] && salvos[1].p_dias === null && salvos[1].p_inicio === null && salvos[1].p_repassar === false
    );
    await fim(b, p, erros);
  }

  console.log('\n== Central, corretor ==');
  {
    const est = {
      conversas: [conversa(1), conversa(2)],
      leads: [lead(1), lead(2)],
      prazos: [prazo(1, 4), prazo(2, 25)]
    };
    const { b, p, erros } = await abrir('thecred/atendimento', { ...COM, antes: rotas(est), usuario: ANA });
    checa(
      'o aviso conta os leads e mostra o mais urgente',
      /2 leads esperam seu primeiro contato/.test(await p.textContent('#at-prazo')) &&
        /[34] min para atender/.test(await p.textContent('#at-prazo')),
      await p.textContent('#at-prazo')
    );
    checa(
      'na lista, o que vence logo muda de cor',
      !!(await p.$('.at-item[data-id="at1"] .sb-prazo-perto')) &&
        !!(await p.$('.at-item[data-id="at2"] .sb-prazo-ok'))
    );
    await p.click('.at-item[data-id="at1"]');
    await p.waitForTimeout(300);
    if (process.env.FOTOS) await p.screenshot({ path: process.env.FOTOS + '/prazo-central.png' });
    await p.click('[data-acao="atContato"][data-meio="ligacao"]');
    await p.waitForTimeout(600);
    checa(
      'registrar ligação manda a conversa e o meio',
      JSON.stringify(est.pedidos.rpc) === JSON.stringify([{ p_atendimento: 'at1', p_meio: 'ligacao' }]),
      JSON.stringify(est.pedidos.rpc)
    );
    checa(
      'e o prazo some do lead, sem mexer no outro',
      !(await p.$('.at-contato')) &&
        !(await p.$('.at-item[data-id="at1"] .sb-prazo')) &&
        !!(await p.$('.at-item[data-id="at2"] .sb-prazo'))
    );
    // O lead 1 passou para outro corretor e o 3 chegou.
    est.conversas = [conversa(2), conversa(3)];
    est.leads = [lead(2), lead(3)];
    est.prazos = [prazo(2, 25), prazo(3, 30)];
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForTimeout(900);
    const avisos = await p.textContent('#at-toasts');
    checa('avisa o lead que chegou', /Novo lead para você: Lead 3/.test(avisos), avisos);
    checa(
      'e fecha a conversa que foi para outro, com aviso',
      /foi para outro corretor/.test(avisos) && (await p.$eval('#at-conversa', e => e.hidden)),
      avisos
    );
    await fim(b, p, erros);
  }

  console.log('\n== Central, gestor ==');
  {
    const est = {
      conversas: [conversa(1), conversa(2)],
      leads: [lead(1), lead(2)],
      prazos: [prazo(1, -10, { estado: 'parado', corretor_nome: 'Ana ' + XSS }), prazo(2, 25)]
    };
    const { b, p, erros } = await abrir('thecred/atendimento', { ...COM, antes: rotas(est) });
    checa(
      'o gestor vê só os vencidos no aviso',
      /^1 lead com prazo vencido/.test((await p.textContent('#at-prazo')).trim()),
      await p.textContent('#at-prazo')
    );
    await p.click('.at-aba[data-aba="distribuidas"]');
    await p.click('.at-item[data-id="at1"]');
    await p.waitForTimeout(300);
    checa('e quem não atendeu', /Ana .*ainda não falou/.test(await p.textContent('.at-contato')));
    await fim(b, p, erros);
  }

  console.log('\n== Funil de Leads ==');
  {
    const est = { conversas: [], leads: [lead(1)], prazos: [prazo(1, 12)] };
    const { b, p, erros } = await abrir('thecred/crm', { ...COM, antes: rotas(est), usuario: ANA });
    checa(
      'o cartão mostra quanto falta',
      /1[12] min para atender/.test(await p.textContent('.lead-card[data-id="c1"] .sb-prazo'))
    );
    if (process.env.FOTOS) await p.screenshot({ path: process.env.FOTOS + '/prazo-funil.png' });
    est.leads = [lead(2)];
    est.prazos = [prazo(2, 30)];
    await p.waitForTimeout(20800);
    checa(
      'lead antigo que veio pelo repasse aparece, e o que passou adiante sai',
      !!(await p.$('.lead-card[data-id="c2"] .sb-prazo')) && !(await p.$('.lead-card[data-id="c1"]'))
    );
    checa('corretor não pede o resumo da equipe', est.pedidos.resumo === 0);
    await fim(b, p, erros);
  }

  console.log('\n== Dashboard do gestor ==');
  {
    const n = (nome, x) => ({
      nome,
      recebidos: 10,
      no_prazo: 6,
      atrasados: 1,
      repassados: 1,
      parados: 0,
      esperando: 2,
      mediana_min: 95,
      ...x
    });
    const est = {
      conversas: [],
      leads: [lead(1)],
      prazos: [],
      resumo: { ligado: true, geral: n(null, {}), corretores: [n('Ana ' + XSS, {})] }
    };
    const { b, p, erros } = await abrir('thecred/crm?vista=dashboard', { ...COM, antes: rotas(est) });
    await p.waitForTimeout(400);
    const t = await p.textContent('.dash-prazo');
    checa(
      'percentual sobre quem já fechou (6 de 8) e tempo legível',
      /75% no prazo/.test(t) && /1 h 35 min/.test(t),
      t.replace(/\s+/g, ' ').slice(0, 200)
    );
    checa(
      'o item "Tempo até o primeiro contato" deixa de aparecer como pendência',
      !/o lead não registra quando alguém falou/.test(await p.textContent('#tab-dash'))
    );
    checa('o resumo é pedido uma vez por período', est.pedidos.resumo === 1, String(est.pedidos.resumo));
    if (process.env.FOTOS)
      await p
        .$eval('.dash-prazo', e => e.scrollIntoView())
        .then(() => p.screenshot({ path: process.env.FOTOS + '/prazo-dash.png' }));
    await p.setViewportSize({ width: 375, height: 800 });
    const larg = await p.evaluate(() => {
      const total = () => document.documentElement.scrollWidth;
      const com = total();
      const s = /** @type {HTMLElement} */ (document.querySelector('.dash-prazo'));
      s.style.display = 'none';
      const sem = total();
      s.style.display = '';
      const culpados = [...document.querySelectorAll('body *')]
        .filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.dash-prazo'))
        .slice(0, 6)
        .map(e => e.tagName + '.' + e.className);
      return { com, sem, culpados };
    });
    checa('no celular a tabela rola dentro dela, não a página', larg.com === larg.sem, JSON.stringify(larg));
    await fim(b, p, erros);
  }
  {
    const est = { conversas: [], leads: [lead(1)], prazos: [] };
    const { b, p } = await abrir('thecred/crm?vista=dashboard', { ...COM, antes: rotas(est) });
    checa(
      'sem o SQL, o painel fica como era',
      !(await p.$('.dash-prazo')) && /Tempo até o primeiro contato/.test(await p.textContent('#tab-dash'))
    );
    await b.close();
  }

  process.exit(resumo(todos) ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
