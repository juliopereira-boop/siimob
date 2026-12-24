// Venda: contrato, envio para assinatura eletrônica, andamento e conclusão da assinatura.
const { palco } = require('../../ferramentas/palco');
const segura = p =>
  p.evaluate(() => {
    const tira = Element.prototype.remove;
    Element.prototype.remove = function () {
      if (!this.classList || !this.classList.contains('toast')) tira.call(this);
    };
  });
palco('venda', async ({ abrir, foto, calmo, sql }) => {
  const M = '#modal-dossie .modal';
  const id = nome =>
    sql(`select id from a1_comerciais where origem_snapshot->'participantes'->0->>'nome' = '${nome}'`);
  const pdf = {
    name: 'contrato-otto-bandeira.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%%EOF')
  };
  const aspas = t => `'${String(t).replace(/'/g, "''")}'`;
  const abrirContrato = async (nome, opc = {}) => {
    const p = await abrir('comercial?id=' + id(nome), { tela: { width: 1480, height: 1000 }, ...opc });
    await p.waitForSelector('#modal-dossie:not(.hidden)');
    await calmo(p);
    await p.click('#dos-tabs [data-dt=contrato]');
    await calmo(p, 500);
    await segura(p);
    return p;
  };
  // Sem conta conectada: registrar e marcar como assinado à mão.
  const semConta = async () => {
    const p = await abrirContrato('Otto Bandeira');
    await p.selectOption('#ct-status', 'GERADO');
    await p.setInputFiles('#ct-arq', pdf);
    await foto(p, 'registrar-contrato-1', {
      de: M,
      folga: 22,
      marcas: [
        { em: '#dos-tabs [data-dt=contrato]', n: 1 },
        { em: '#ct-status', n: 2 },
        { em: '#ct-arq', n: 3 },
        { em: '#btn-ct', n: 4 }
      ]
    });
    await p.click('#btn-ct');
    await p.locator('[data-acao=marcarAssinado]').waitFor();
    await calmo(p);
    await foto(p, 'registrar-contrato-2', {
      de: M,
      folga: 22,
      marcas: [
        { em: p.locator('[data-acao=baixarContrato]').first(), n: 1 },
        { em: '[data-acao=marcarAssinado]', n: 2 }
      ]
    });
    await p.click('[data-acao=marcarAssinado]');
    await p.locator('#ct-lista .pill.ok').waitFor();
    await calmo(p);
    await foto(p, 'registrar-contrato-3', {
      de: M,
      folga: 22,
      marcas: [p.locator('#ct-lista .linha').first()]
    });
  };
  await semConta();

  // Conta de assinatura conectada só nesta cópia do banco.
  sql(`insert into a1_assinatura_conexoes (tenant_id, provedor, ambiente, conta, codigo, segredo_id, padrao)
       values (demo.t(), 'clicksign', 'producao', 'Vila Nova Imóveis', repeat('ab', 24), gen_random_uuid(), true) on conflict do nothing`);
  const funcoes = {
    assinaturas: c => {
      if (c.acao === 'enviar') {
        const a =
          sql(`insert into a1_assinaturas (tenant_id, co_contrato_id, provedor, titulo, situacao, arquivo, prazo, em_ordem, enviado_em)
          select demo.t(), id, 'clicksign', ${aspas(c.titulo)}, 'enviada', storage_key, current_date + ${Number(c.prazo_dias)}, ${!!c.em_ordem}, now() from a1_co_contratos where id = '${c.contrato_id}' returning id`)
            .split('\n')[0]
            .trim();
        c.pessoas.forEach((x, i) =>
          sql(`insert into a1_assinatura_pessoas (assinatura_id, tenant_id, ordem, nome, email, papel, link)
            values ('${a}', demo.t(), ${i + 1}, ${aspas(x.nome)}, ${aspas(x.email)}, ${aspas(x.papel)}, 'https://assinatura.exemplo.com/${i}')`)
        );
        sql(
          `update a1_co_contratos set status = 'AGUARDANDO_ASSINATURA', provedor = 'Clicksign' where id = '${c.contrato_id}'`
        );
        return { id: a, avisado: true };
      }
      if (c.acao === 'cancelar') {
        sql(`update a1_assinaturas set situacao = 'cancelada', concluido_em = now() where id = '${c.id}'`);
        sql(
          `update a1_co_contratos set status = 'GERADO' where id = (select co_contrato_id from a1_assinaturas where id = '${c.id}')`
        );
        return { situacao: 'cancelada' };
      }
      return c.acao === 'conferir' ? { recente: false } : { ok: true };
    }
  };
  const p = await abrirContrato('Nádia Cordeiro', { funcoes });
  await foto(p, 'enviar-para-assinatura-1', { de: M, folga: 22, marcas: ['[data-acao=assinarContrato]'] });
  await p.click('[data-acao=assinarContrato]');
  await p.waitForSelector('#ass-janela');
  await p.click('[data-acao=assMais]');
  const l = p.locator('#ass-lista .ass-linha').last();
  await l.locator('[data-c=nome]').fill('Helena Duarte');
  await l.locator('[data-c=email]').fill('helena@exemplo.com');
  await l.locator('[data-c=papel]').selectOption('vendedor');
  await foto(p, 'enviar-para-assinatura-2', {
    de: '#ass-janela',
    folga: 22,
    marcas: [
      { em: '#ass-prazo', n: 1 },
      { em: '#ass-lista', n: 2 },
      { em: '[data-acao=assMais]', n: 3 },
      { em: '#ass-ordem', n: 4 },
      { em: '#ass-ok', n: 5 }
    ]
  });
  await p.click('#ass-ok');
  await p.locator('.ass').waitFor();
  await calmo(p, 600);
  await foto(p, 'enviar-para-assinatura-3', { altura: 900, marcas: ['.ass', '.toast'] });
  // Um já assinou.
  sql(
    `update a1_assinatura_pessoas set situacao = 'assinou', assinou_em = now() - interval '1 hour' where ordem = 1`
  );
  await p.click('[data-acao=assAtualizar]');
  await calmo(p, 900);
  await foto(p, 'acompanhar-a-assinatura-1', {
    de: '.ass',
    folga: 24,
    marcas: [
      { em: p.locator('.ass-info').first(), n: 1 },
      { em: p.locator('[data-acao=assCopiar]').last(), n: 2 },
      { em: '[data-acao=assAtualizar]', n: 3 },
      { em: '[data-acao=assLembrar]', n: 4 },
      { em: '[data-acao=assCancelar]', n: 5 }
    ]
  });
  await p.click('[data-acao=assLembrar]');
  await calmo(p, 700);
  await foto(p, 'acompanhar-a-assinatura-2', {
    de: '.ass',
    folga: 24,
    marcas: [p.locator('.ass-aviso').first()]
  });
  // Todos assinaram: o contrato vira assinado sozinho.
  const foi = sql(`select id from a1_assinaturas limit 1`);
  sql(`update a1_assinatura_pessoas set situacao = 'assinou', assinou_em = now()`);
  sql(
    `update a1_assinaturas set situacao = 'assinada', arquivo_assinado = arquivo, concluido_em = now() where id = '${foi}'`
  );
  sql(
    `select set_config('a1.assinatura', '1', false); update a1_co_contratos set status = 'ASSINADO', assinado_em = now() where id = (select co_contrato_id from a1_assinaturas where id = '${foi}')`
  );
  await p.click('[data-acao=assAtualizar]');
  await calmo(p, 900);
  await foto(p, 'acompanhar-a-assinatura-3', {
    de: '#ct-lista',
    folga: 24,
    marcas: [
      { em: p.locator('#ct-lista .pill.ok').first(), n: 1 },
      { em: '[data-acao=assAbrir]', n: 2 }
    ]
  });

  // Cancelar um pedido em andamento.
  const q = await abrirContrato('Raquel Dantas', { funcoes });
  await q.click('[data-acao=assinarContrato]');
  await q.waitForSelector('#ass-janela');
  await q.click('#ass-ok');
  await q.locator('.ass').waitFor();
  await calmo(q, 500);
  await foto(q, 'cancelar-a-assinatura-1', { de: '.ass', folga: 24, marcas: ['[data-acao=assCancelar]'] });
  await q.click('[data-acao=assCancelar]');
  await calmo(q, 900);
  await foto(q, 'cancelar-a-assinatura-2', {
    de: '#ct-lista',
    folga: 24,
    marcas: [
      { em: '.ass-selo', n: 1 },
      { em: '[data-acao=assinarContrato]', n: 2 }
    ]
  });
});
