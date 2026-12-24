// A tela de Integrações, a assinatura eletrônica e o registro de integrações.
const { palco } = require('../../ferramentas/palco');
const { solto, area } = require('./comum');

palco('integracoes', async ({ abrir, foto, calmo, sql }) => {
  const contas = [];
  const assinaturas = b => {
    if (b.acao === 'estado') return { contas, docusign: true };
    if (b.acao === 'conectar')
      contas.push({
        provedor: b.provedor,
        conta: 'Vila Nova Imóveis',
        ambiente: b.ambiente,
        padrao: !contas.length,
        problema: null,
        abertas: 0
      });
    if (b.acao === 'desconectar')
      contas.splice(
        contas.findIndex(c => c.provedor === b.provedor),
        1
      );
    return { ok: true };
  };
  const funcoes = {
    assinaturas,
    'meta-connect': () => ({
      connected: true,
      connected_at: new Date(Date.now() - 12 * 864e5).toISOString(),
      ativo: true
    }),
    'atendimento-conectores': () => ({
      ia: {
        configurada: true,
        propria: false,
        plataforma_disponivel: true,
        modelo: 'gpt-4.1-mini',
        teste_ok: true
      },
      whatsapp: { servidor_configurado: true, estado: 'nao_criado' },
      oficial: { configurado: true, estado: 'nao_criado' }
    })
  };

  // ── A tela de Integrações ──────────────────────────────────────────────────
  let p = await abrir('configuracoes/integracoes', { funcoes, tela: { width: 1480, height: 1240 } });
  await p.waitForSelector('#asc-selo:not([hidden])');
  await calmo(p, 600);
  await foto(p, 'conhecer-as-integracoes-2', {
    altura: await area(p, '#ass-card', 0, 0, 14).then(a => a.y + a.height),
    marcas: [
      { em: '#cfg-elia-link', n: 1 },
      { em: '#meta-status', n: 2 }
    ]
  });
  await p.click('.cfg-back-btn:visible');
  const cartao = p.locator('.cfg-hub-card[data-view=integracoes]');
  await cartao.scrollIntoViewIfNeeded();
  await calmo(p, 500);
  const g = await p.locator('.cfg-grupo', { has: cartao }).boundingBox();
  await foto(p, 'conhecer-as-integracoes-1', {
    de: { x: g.x, y: g.y, width: 640, height: g.height },
    folga: 16,
    marcas: [cartao]
  });

  // ── Clicksign e ZapSign ────────────────────────────────────────────────────
  p = await abrir('configuracoes/integracoes', { funcoes, tela: { width: 1280, height: 1900 } });
  await p.waitForSelector('[data-prov=clicksign] [data-acao=assCtAbrir]');
  await foto(p, 'conectar-a-assinatura-eletronica-1', {
    de: '#ass-card',
    folga: 12,
    marcas: [p.locator('[data-prov=clicksign] [data-acao=assCtAbrir]')]
  });
  await p.click('[data-prov=clicksign] [data-acao=assCtAbrir]');
  await p.fill('#asc-chave', 'exemplo-do-manual-nao-e-chave');
  await foto(p, 'conectar-a-assinatura-eletronica-2', {
    de: await area(p, '[data-prov=clicksign]', 0, 34, 0),
    folga: 0,
    marcas: [
      { em: solto(p, 'label:has(#asc-chave)'), n: 1 },
      { em: solto(p, 'label:has(#asc-amb)'), n: 2 },
      { em: '[data-acao=assCtConectar]', n: 3 }
    ]
  });
  await p.click('[data-acao=assCtConectar]');
  await p.waitForSelector('text=Clicksign conectada.');
  await foto(p, 'conectar-a-assinatura-eletronica-3', {
    de: '#ass-card',
    folga: 12,
    marcas: [
      { em: '#asc-selo', n: 1 },
      { em: '#asc-aviso', n: 2 }
    ]
  });

  // ── DocuSign, conta padrão e desconectar ───────────────────────────────────
  p = await abrir('configuracoes/integracoes', { funcoes, tela: { width: 1280, height: 1900 } });
  await p.waitForSelector('[data-acao=assCtDocusign]');
  await foto(p, 'conectar-a-docusign-1', {
    de: '#ass-card',
    folga: 12,
    marcas: ['[data-acao=assCtDocusign]']
  });
  contas.push({
    provedor: 'docusign',
    conta: 'Vila Nova Imóveis',
    ambiente: 'producao',
    padrao: false,
    problema: null,
    abertas: 2
  });
  p = await abrir('configuracoes/integracoes', { funcoes, tela: { width: 1280, height: 1900 } });
  await p.waitForSelector('[data-prov=docusign] [data-acao=assCtPadrao]');
  await foto(p, 'conectar-a-docusign-2', {
    de: '#ass-card',
    folga: 12,
    marcas: [
      { em: '[data-acao=assCtPadrao]', n: 1 },
      { em: '[data-prov=docusign] [data-acao=assCtDesligar]', n: 2 }
    ]
  });

  // ── Registro de integrações ────────────────────────────────────────────────
  // Os dados de todos chegam no mesmo segundo: aqui cada linha ganha a sua hora.
  sql(`delete from a1_integra_eventos where motivo ~ '^[a-z]+_[a-z_]+$'`);
  sql(`update a1_integra_eventos e set criado_em = now() - x.n * interval '5 hours 13 minutes' from (
    select id, row_number() over (order by (motivo is not null) desc, md5(id::text)) - 1 + 1.3 as n from a1_integra_eventos) x where x.id = e.id`);
  p = await abrir('configuracoes');
  const reg = p.locator('.cfg-hub-card', { hasText: 'Registro de integrações' });
  await reg.scrollIntoViewIfNeeded();
  const c = await p.locator('.cfg-grupo', { has: reg }).boundingBox();
  await foto(p, 'consultar-o-registro-de-integracoes-1', {
    de: { x: c.x, y: c.y, width: 640, height: c.height },
    folga: 16,
    marcas: [reg]
  });
  await reg.click();
  await p.waitForSelector('#integra-corpo table');
  await calmo(p, 400);
  await foto(p, 'consultar-o-registro-de-integracoes-2', {
    altura: 640,
    marcas: [p.locator('#integra-corpo tr', { hasText: 'BLOQUEADO' }).first()]
  });
});
