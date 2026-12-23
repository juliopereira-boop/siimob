// Quadro grande não trava: lotes, só a vista aberta e uma busca por digitação.
//
// POR QUE ESTE ARQUIVO EXISTE
// Com três mil leads, cada letra na busca remontava todos os cartões, inclusive os
// da vista escondida, e a digitação parava. As três correções cortam trabalho, e
// cortar trabalho é como se perde cartão: aqui se confere que o que NÃO foi
// desenhado continua contado, aparece ao rolar e é achado pela busca.
const { abrir, checa, resumo } = require('./comum');

const N = 200;
const leads = Array.from({ length: N }, (_, i) => ({
  id: 'L' + i,
  tenant_id: 't1',
  module_key: 'crm',
  stage_id: 'e1',
  stage_name: 'Novo',
  client_name: 'Cliente ' + String(i).padStart(3, '0'),
  contract_value: 1000,
  created_at: new Date(Date.UTC(2026, 10, 1) - i * 60000).toISOString(),
  payload: {}
}));
const etapas = [
  {
    id: 'e1',
    module_key: 'crm',
    group_key: 'vendas',
    name: 'Novo',
    color: '#0e8c7f',
    position: 1,
    is_initial: true
  },
  { id: 'e2', module_key: 'crm', group_key: 'vendas', name: 'Contato', color: '#0e8c7f', position: 2 }
];
const rotas = (url, m) => {
  if (url.includes('/rest/v1/a1_stages') && url.includes('module_key=eq.crm')) return etapas;
  if (m === 'GET' && url.includes('/rest/v1/a1_cases') && url.includes('module_key=eq.crm'))
    return url.includes('created_at=gte.') ? [] : leads;
  return undefined;
};

(async () => {
  const todos = [];
  console.log('== LEADS: 200 NA MESMA ETAPA ==');
  {
    const { b, p, erros } = await abrir('crm.html', { modulos: ['crm'], antes: rotas });
    const cartoes = () => p.locator('.lead-card').count();
    const inicio = await cartoes();
    checa('desenha só o começo', inicio > 0 && inicio < N, String(inicio));
    checa('o topo da coluna conta todos', (await p.textContent('.k-col-count')).trim() === String(N));
    checa('e o valor também', /200\.000/.test(await p.textContent('.k-col-fin')));
    checa('avisa que há mais', /role para ver mais/.test(await p.textContent('.k-col-body')));
    for (let i = 0; i < 40 && (await cartoes()) < N; i++) {
      await p.evaluate(() => {
        const m = document.querySelector('[data-lote]');
        if (m) m.scrollIntoView();
      });
      await p.waitForTimeout(90);
    }
    checa('rolando, chega o resto', (await cartoes()) === N, String(await cartoes()));
    const ids = await p.$$eval('.lead-card', l => l.map(x => x.dataset.id));
    checa('sem repetir nem pular, na ordem', ids.join() === leads.map(l => l.id).join());
    checa('e a marca some', (await p.locator('[data-lote]').count()) === 0);

    console.log('\n-- Busca --');
    await p.evaluate(() => {
      window.__REDESENHOS = 0;
      new MutationObserver(() => window.__REDESENHOS++).observe(document.getElementById('kanban'), {
        childList: true
      });
    });
    await p.locator('#lead-search').pressSequentially('Cliente 19', { delay: 25 });
    await p.waitForTimeout(500);
    checa(
      'dez letras, um redesenho',
      (await p.evaluate(() => window.__REDESENHOS)) === 1,
      String(await p.evaluate(() => window.__REDESENHOS))
    );
    checa('a busca acha quem nem tinha sido desenhado', (await cartoes()) === 10, String(await cartoes()));

    console.log('\n-- Só a vista aberta --');
    await p.fill('#lead-search', '');
    await p.waitForTimeout(400);
    await p.evaluate(() => switchTab('lista'));
    await p.evaluate(() => (window.__REDESENHOS = 0));
    await p.evaluate(() => {
      G.leads.push({ ...G.leads[0], id: 'NOVO', client_name: 'Chegou Agora' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.waitForTimeout(500);
    checa(
      'na Listagem, o quadro escondido não é remontado',
      (await p.evaluate(() => window.__REDESENHOS)) === 0
    );
    await p.evaluate(() => switchTab('funil'));
    checa(
      'ao voltar para o Andamento, vem com o que mudou',
      (await p.textContent('.k-col-count')).trim() === String(N + 1)
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\n== REGISTRO: SALVAR REDESENHA SÓ O QUE ESTÁ À VISTA ==');
  {
    const { b, p, erros } = await abrir('registro-listagem.html');
    const r = await p.evaluate(async () => {
      const antes = document.getElementById('rg-kanban').innerHTML;
      return { quadro: antes.length, linhas: document.querySelectorAll('#rg-list-tbody tr').length };
    });
    checa('a lista abre preenchida', r.linhas > 0);
    checa('e o quadro nem foi montado', r.quadro === 0, String(r.quadro));
    checa(
      'os filtros nascem com os cadastros',
      (await p.evaluate(() => document.getElementById('rg-list-stage').options.length)) > 1
    );
    todos.push(...erros);
    await b.close();
  }
  process.exit(resumo(todos) ? 1 : 0);
})();
