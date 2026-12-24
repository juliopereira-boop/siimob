// Disposição: mapa, filtros, ficha da unidade e as decisões do gestor.
const { palco } = require('../../ferramentas/palco');
palco('disposicao', async ({ abrir, foto, calmo, sql }) => {
  const mapa = async (como, emp = 'Parque dos Mangues', h = 900) => {
    const p = await abrir('disposicao', { como, tela: { width: 1480, height: h } });
    await p.selectOption('#dp-emp', { label: emp });
    await calmo(p, 700);
    return p;
  };
  const un = (p, bloco, n) =>
    p.locator(
      `.un[data-id="${sql(`select id from a1_unidades where codigo='${bloco}-${n}' and empreendimento_id = (select id from a1_developments where name = '${p.emp || 'Parque dos Mangues'}')`)}"]`
    );
  const ficha = async (p, bloco, n) => {
    await un(p, bloco, n).click();
    await p.waitForSelector('#dp-gaveta-fundo:not([hidden])');
    await calmo(p, 500);
  };
  const G = '#dp-gaveta';
  const geral = async () => {
    const p = await mapa();
    await foto(p, 'consultar-o-mapa-1', {
      marcas: [
        { em: '#dp-emp', n: 1 },
        { em: '#dp-resumo', n: 2 },
        { em: '#dp-ao-vivo', n: 3 }
      ]
    });
    await p.locator('#dp-mapa > *').first().scrollIntoViewIfNeeded();
    await foto(p, 'consultar-o-mapa-2', { de: [un(p, 'B2', '401'), un(p, 'B2', '104')], folga: 40 });
    // Filtros
    await p.selectOption('#dp-f-tipologia', { label: '3 quartos' });
    await p.locator('.dp-chip[data-status=disponivel]').click();
    await calmo(p);
    await foto(p, 'filtrar-unidades-1', {
      altura: 860,
      marcas: [
        { em: '.dp-chip[data-status=disponivel]', n: 1 },
        { em: '#dp-busca', n: 2 },
        { em: '#dp-f-tipologia', n: 3 }
      ]
    });
    await p.click('#dp-modo-lista');
    await calmo(p);
    await foto(p, 'filtrar-unidades-2', { altura: 760, marcas: ['#dp-modo-lista'] });
  };
  const semFicha = async () => {
    sql(`insert into a1_developments (id, tenant_id, name, tipo, qtd_blocos, pavimentos, unidades_pav, unit_count, units, estado, cidade)
      select gen_random_uuid(), tenant_id, 'Vista do Porto', 'blocos', 1, 3, 4, 12, (select jsonb_agg(format('B1-%s', pv*100+u) order by pv, u) from generate_series(1,3) pv, generate_series(1,4) u), 'MA', 'São Luís' from a1_developments where name = 'Residencial Farol'`);
    const p = await mapa('helena', 'Vista do Porto');
    await foto(p, 'consultar-o-mapa-3', { altura: 800, marcas: [p.locator('text=Gerar as fichas agora')] });
    await p.locator('text=Gerar as fichas agora').click();
    await calmo(p, 900);
  };
  const fichas = async () => {
    const p = await mapa('helena', 'Parque dos Mangues', 1180);
    await ficha(p, 'B2', '202');
    await foto(p, 'ver-a-ficha-1', { altura: 900, marcas: [un(p, 'B2', '202')] });
    await p.locator(G + ' .dp-x').click();
    await p.selectOption('#dp-emp', { label: 'Residencial Farol' });
    await calmo(p, 700);
    p.emp = 'Residencial Farol';
    await ficha(p, 'B1', '403');
    await foto(p, 'ver-a-ficha-2', { de: '#dp-hist', folga: 24 });
    await p.locator(G + ' .dp-x').click();
    p.emp = '';
    await p.selectOption('#dp-emp', { label: 'Parque dos Mangues' });
    await calmo(p, 700);
    await ficha(p, 'B2', '401');
    await foto(p, 'ver-a-ficha-3', { de: G + ' .dp-ficha-rs', folga: 24 });
    // Prorrogar e cancelar
    const alvo = '#dp-pergunta .dp-modal';
    await foto(p, 'prorrogar-ou-cancelar-reserva-1', {
      de: { x: 1010, y: 0, width: 470, height: 700 },
      folga: 0,
      marcas: [
        { em: p.locator(G + ' button', { hasText: 'Prorrogar' }), n: 1 },
        { em: p.locator(G + ' button', { hasText: 'Cancelar reserva' }), n: 2 }
      ]
    });
    await p.locator(G + ' button', { hasText: 'Prorrogar' }).click();
    await foto(p, 'prorrogar-ou-cancelar-reserva-2', { de: alvo, folga: 24, marcas: ['#dp-pg-ok'] });
    await p.click('#dp-pg-ok');
    await calmo(p, 700);
    await p.locator(G + ' button', { hasText: 'Cancelar reserva' }).click();
    await p.fill('#pg-motivo', 'Cliente escolheu outro empreendimento');
    await foto(p, 'prorrogar-ou-cancelar-reserva-3', { de: alvo, folga: 24, marcas: ['#dp-pg-ok'] });
  };
  const gestor = async () => {
    const p = await mapa('renata', 'Parque dos Mangues', 1000);
    await ficha(p, 'B2', '103');
    const b = t => p.locator(G + ' button', { hasText: t });
    const alvo = '#dp-pergunta .dp-modal';
    await foto(p, 'bloquear-unidade-1', { marcas: [b('Bloquear')], altura: 820 });
    await b('Bloquear').click();
    await p.fill('#pg-motivo', 'Permuta em negociação com o dono do terreno');
    const d = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
    await p.fill('#pg-ate', d + 'T18:00');
    await foto(p, 'bloquear-unidade-2', {
      de: alvo,
      folga: 24,
      marcas: [
        { em: '#pg-motivo', n: 1 },
        { em: '#pg-ate', n: 2 },
        { em: '#dp-pg-ok', n: 3 }
      ]
    });
    await p.click('#dp-pg-ok');
    await calmo(p, 900);
    await foto(p, 'bloquear-unidade-3', { altura: 820, marcas: [b('Desbloquear')] });
    await p.locator(G + ' .dp-x').click();
    await ficha(p, 'B2', '404');
    await b('Marcar como vendida').click();
    await p.fill('#pg-motivo', 'Venda feita no estande antes do sistema');
    await foto(p, 'venda-por-fora-e-distrato-1', { de: alvo, folga: 24, marcas: ['#dp-pg-ok'] });
    await p.click('#dp-pg-ok');
    await calmo(p, 900);
    await foto(p, 'venda-por-fora-e-distrato-2', { altura: 820, marcas: [b('Registrar distrato')] });
    await b('Registrar distrato').click();
    await p.fill('#pg-motivo', 'Cliente perdeu a renda e desistiu');
    await foto(p, 'venda-por-fora-e-distrato-3', { de: alvo, folga: 24, marcas: ['#pg-motivo'] });
    await p.click('#dp-pg-ok');
    await calmo(p, 700);
  };
  await Promise.all([geral(), fichas(), gestor()]);
  await semFicha();
});
