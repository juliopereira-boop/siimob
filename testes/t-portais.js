// Configurações › Integrações › ZAP, VivaReal e OLX.
//
// O que precisa valer:
//   - sem o módulo de Leads, ou para parceiro, o cartão nem existe no DOM;
//   - nasce desligado: só ativando aparece o endereço, com o código da empresa;
//   - funil de venda e de aluguel vão para o banco como foram escolhidos;
//   - cada aviso aparece com o resultado e o motivo; tentar de novo e trocar o
//     endereço chamam a função certa, e o erro do banco vira frase;
//   - nome de cliente vindo do portal nunca vira HTML.
const { abrir, checa, resumo } = require('./comum');

const COD = 'ab12'.repeat(12);
const COD2 = 'cd34'.repeat(12);
const LEADS = [
  {
    quando: '2026-12-24T13:05:00Z',
    nome: 'Maria <img src=x onerror="window.__XSS=1">',
    anuncio: 'AP"10',
    tipo: 'VISIT_REQUEST',
    status: 'criado',
    detalhe: null,
    etapa: 'Lead Recebido'
  },
  { quando: '2026-12-24T12:05:00Z', nome: 'João Lima', anuncio: 'AP77', tipo: 'PHONE_VIEW', status: 'junto' },
  {
    quando: '2026-12-24T11:05:00Z',
    nome: 'Caso Sem Código',
    tipo: 'CONTACT_FORM',
    status: 'erro',
    detalhe: 'sem_anuncio'
  }
];

function banco(e) {
  return (url, metodo, corpo) => {
    if (url.includes('/rest/v1/a1_stages?module_key=eq.crm'))
      return [
        { group_key: 'vendas', name: 'Lead Recebido', is_initial: true, position: 0 },
        { group_key: 'locacao', name: 'Lead de Locação', is_initial: true, position: 20 }
      ];
    const m = /rpc\/(a1_portais_\w+)/.exec(url);
    if (!m) return undefined;
    const p = JSON.parse(corpo || '{}');
    e.chamadas.push([m[1], p]);
    if (m[1] === 'a1_portais_config') return e.cfg;
    if (m[1] === 'a1_portais_lista') return e.leads || [];
    if (m[1] === 'a1_portais_salvar') {
      e.cfg = {
        configurado: true,
        ativo: p.p_ativo,
        codigo: COD,
        funil_venda: p.p_funil_venda,
        funil_aluguel: p.p_funil_aluguel,
        ultimo_em: e.leads ? '2026-12-24T13:05:00Z' : null,
        pendentes: e.leads ? 1 : 0
      };
      return e.cfg;
    }
    if (m[1] === 'a1_portais_trocar_endereco') return (e.cfg = { ...e.cfg, codigo: COD2 });
    if (m[1] === 'a1_portais_reprocessar') {
      e.cfg = { ...e.cfg, pendentes: 0 };
      return { ok: true, entraram: 1, falharam: 0 };
    }
    return undefined;
  };
}
const texto = (p, sel) => p.evaluate(s => (document.querySelector(s) || {}).textContent || '', sel);
const ultima = (e, fn) => (e.chamadas.filter(c => c[0] === fn).pop() || [])[1];

(async () => {
  const erros = [];

  console.log('\nQuem não tem não vê');
  {
    const e = { cfg: { configurado: false }, chamadas: [] };
    const a = await abrir('thecred/configuracoes#integracoes', { antes: banco(e), modulos: [] });
    await a.p.waitForSelector('#meta-card');
    await a.p.waitForTimeout(700);
    checa('sem o módulo de Leads o cartão não existe', (await a.p.locator('#portais-card').count()) === 0);
    checa('e nada é perguntado ao banco', e.chamadas.length === 0);
    erros.push(...a.erros);
    await a.b.close();
  }
  {
    const e = { cfg: { configurado: false }, chamadas: [] };
    const a = await abrir('thecred/configuracoes#integracoes', {
      antes: banco(e),
      modulos: ['crm'],
      usuario: { id: 'p1', tenant_id: 't1', name: 'Correspondente', role: 'partner', partner_type: 'cca' }
    });
    await a.p.waitForTimeout(1200);
    checa(
      'para parceiro também não',
      (await a.p.locator('#portais-card').count()) === 0 && !e.chamadas.length
    );
    await a.b.close();
  }

  console.log('\nAtivar');
  const e = { cfg: { configurado: false }, chamadas: [] };
  const {
    b,
    p,
    erros: er
  } = await abrir('thecred/configuracoes#integracoes', { antes: banco(e), modulos: ['crm'] });
  await p.waitForSelector('#portais-corpo [data-acao="portaisAtivar"]');
  checa('nasce como não conectado', /Não conectado/.test(await texto(p, '#portais-selo')));
  checa('sem endereço na tela', (await p.locator('#portais-url').count()) === 0);
  await p.click('[data-acao="portaisAtivar"]');
  await p.waitForSelector('#portais-url');
  checa(
    'ativar mostra o endereço da empresa',
    (await p.inputValue('#portais-url')).endsWith(`/functions/v1/portais-leads/${COD}`),
    await p.inputValue('#portais-url')
  );
  checa(
    'ativou sem funil escolhido',
    JSON.stringify(ultima(e, 'a1_portais_salvar')) ===
      '{"p_ativo":true,"p_funil_venda":null,"p_funil_aluguel":null}'
  );
  checa(
    'avisa que espera o primeiro lead',
    /Aguardando o primeiro lead/.test(await texto(p, '#portais-selo'))
  );
  checa('lista vazia diz o que esperar', /Nenhum lead chegou ainda/.test(await texto(p, '#portais-leads')));

  console.log('\nFunis e leads');
  e.leads = LEADS;
  await p.selectOption('#portais-aluguel', 'locacao');
  await p.click('[data-acao="portaisSalvarFunis"]');
  await p.waitForFunction(() => /Funis salvos/.test(document.querySelector('#portais-aviso').textContent));
  checa(
    'o funil de aluguel vai para o banco',
    ultima(e, 'a1_portais_salvar').p_funil_aluguel === 'locacao' &&
      ultima(e, 'a1_portais_salvar').p_funil_venda === null
  );
  checa('e continua escolhido', (await p.inputValue('#portais-aluguel')) === 'locacao');
  const lista = await texto(p, '#portais-leads');
  checa(
    'mostra quem chegou, o anúncio e o canal',
    /Maria <img/.test(lista) && /Anúncio AP"10 · pediu visita · Lead Recebido/.test(lista),
    lista
  );
  checa('interesse repetido diz que juntou', /João Lima[\s\S]*Juntou ao lead que já existia/.test(lista));
  checa('o que não entrou diz o motivo', /Não entrou · o anúncio está sem código no portal/.test(lista));
  await p.click('[data-acao="portaisReprocessar"]');
  await p.waitForFunction(() => /entrou no funil/.test(document.querySelector('#portais-aviso').textContent));
  checa(
    'tentar de novo some quando não sobra nada',
    (await p.locator('[data-acao="portaisReprocessar"]').count()) === 0
  );

  console.log('\nTrocar o endereço e inativar');
  await p.evaluate(() => (window.confirm = () => false));
  await p.click('[data-acao="portaisTrocar"]');
  checa('desistir não troca', !e.chamadas.some(c => c[0] === 'a1_portais_trocar_endereco'));
  await p.evaluate(() => (window.confirm = () => true));
  await p.click('[data-acao="portaisTrocar"]');
  await p.waitForFunction(c => document.querySelector('#portais-url').value.endsWith(c), COD2);
  checa('trocar mostra o endereço novo', true);
  await p.click('[data-acao="portaisInativar"]');
  await p.waitForSelector('#portais-corpo .mi-faixa');
  checa(
    'inativa: o selo e a faixa dizem',
    /Inativa/.test(await texto(p, '#portais-selo')) && ultima(e, 'a1_portais_salvar').p_ativo === false
  );
  checa('inativar não perde o funil', ultima(e, 'a1_portais_salvar').p_funil_aluguel === 'locacao');
  checa(
    'e oferece ativar de novo',
    (await p.locator('#portais-corpo [data-acao="portaisAtivar"]').count()) === 1
  );

  const S = process.env.FOTOS;
  if (S) await p.locator('#cfg-view-integracoes').screenshot({ path: `${S}/portais.png` });
  console.log('\nCelular');
  await p.setViewportSize({ width: 390, height: 800 });
  checa(
    'cabe na largura do celular',
    await p.evaluate(() => {
      const c = document.querySelector('#portais-card').getBoundingClientRect();
      return (
        c.right <= innerWidth + 1 &&
        document.querySelector('#portais-copiar').getBoundingClientRect().right <= c.right
      );
    })
  );
  checa('nome do cliente não vira HTML', (await p.evaluate(() => window.__XSS || 0)) === 0);
  erros.push(...er);
  await b.close();

  process.exit(resumo(erros) ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
