// A tela Geral, bloco a bloco, o mural de comunicados e a faixa de cobrança.
const { palco } = require('../../ferramentas/palco');

palco('primeiros-passos', async ({ abrir, foto, calmo, sql }) => {
  // ── Geral ──────────────────────────────────────────────────────────────────
  let p = await abrir('geral', { tela: { width: 1480, height: 1040 } });
  await foto(p, 'entender-a-tela-geral-1', {
    marcas: [
      { em: '#hero', n: 1 },
      { em: '#jornada', n: 2 },
      { em: '#kpis', n: 3 },
      { em: '#blocos', n: 4 }
    ]
  });
  await foto(p, 'entender-a-tela-geral-2', { de: ['#jornada', '#kpis'], folga: 14 });
  await foto(p, 'entender-a-tela-geral-3', {
    de: ['#blocos > *:nth-child(1)', '#blocos > *:nth-child(2)'],
    folga: 14,
    marcas: [p.locator('#blocos > *:nth-child(2) a').first()]
  });
  await p.locator('#blocos > *:nth-child(3)').scrollIntoViewIfNeeded();
  await foto(p, 'ver-a-agenda-do-mes-1', {
    de: '#blocos > *:nth-child(3)',
    folga: 14,
    marcas: [
      { em: '.cal-nav', n: 1 },
      { em: '.cal-d.hoje', n: 2 }
    ]
  });
  await p.locator('.cal-d.hoje').click();
  await calmo(p, 400);
  await p.evaluate(() => window.scrollTo(0, 1e6));
  await foto(p, 'ver-a-agenda-do-mes-2', {
    de: '#blocos > *:nth-child(3)',
    folga: 14,
    marcas: ['.cal-dia-detalhe']
  });
  p = await abrir('geral', { como: 'camila', tela: { width: 1480, height: 820 } });
  await foto(p, 'entender-a-tela-geral-4');

  // ── Comunicados do SIIMOB (só dentro deste roteiro) ────────────────────────
  sql(`insert into a1_avisos (titulo, corpo, publicado, publicado_em, link_url, link_texto) values
    ('O manual de uso chegou', E'Agora cada tela tem um passo a passo com imagens.\\n\\nClique na lâmpada, no canto esquerdo do topo, para abrir quando precisar.', true, now(), 'https://siimob.com/manual', 'Abrir o manual'),
    ('Manutenção programada', E'No domingo, das 2h às 4h, o sistema fica fora do ar para uma atualização.', true, now() - interval '1 day', null, null)`);
  p = await abrir('geral');
  await p.waitForSelector('#a1-avisos .av-caixa');
  await foto(p, 'ler-os-comunicados-do-siimob-1', {
    de: { x: 340, y: 160, width: 800, height: 520 },
    folga: 0
  });
  await p.locator('#a1-avisos button', { hasText: 'Próximo' }).click();
  await calmo(p, 400);
  await foto(p, 'ler-os-comunicados-do-siimob-2', {
    de: '#a1-avisos .av-caixa',
    folga: 26,
    marcas: [p.locator('#a1-avisos button', { hasText: 'Entendi' })]
  });
  sql(`delete from a1_avisos`);

  // ── Cobrança do SIIMOB ─────────────────────────────────────────────────────
  sql(
    `insert into a1_cob_assinaturas (tenant_id, ativa, nome, valor, dia_vencimento, situacao, dias_atraso, vencida_desde) values (demo.t(), true, 'Vila Nova Imóveis', 890, 10, 'aviso', 4, current_date - 4)`
  );
  sql(`insert into a1_cob_faturas (tenant_id, asaas_id, descricao, valor, vencimento, status, pago_em, link_fatura) values
    (demo.t(), 'manual-1', 'Assinatura SIIMOB', 890, current_date - 4, 'OVERDUE', null, 'https://pagamento.exemplo.com/fatura'),
    (demo.t(), 'manual-2', 'Assinatura SIIMOB', 890, current_date - 34, 'RECEIVED', current_date - 35, null),
    (demo.t(), 'manual-3', 'Assinatura SIIMOB', 890, current_date - 65, 'RECEIVED', current_date - 66, null)`);
  p = await abrir('geral');
  await p.waitForSelector('#a1-cobranca');
  await foto(p, 'pagar-a-assinatura-do-siimob-1', { altura: 320, marcas: ['#a1-cobranca'] });
  await p.locator('#a1-cobranca').getByText('Ver faturas').click();
  await p.waitForSelector('text=Assinatura SIIMOB');
  await calmo(p, 400);
  await foto(p, 'pagar-a-assinatura-do-siimob-2', {
    de: { x: 380, y: 210, width: 720, height: 440 },
    folga: 0
  });
  sql(`update a1_cob_assinaturas set situacao = 'alerta', dias_atraso = 8, vencida_desde = current_date - 8`);
  p = await abrir('geral');
  await p.waitForSelector('text=Continuar para o sistema');
  await foto(p, 'pagar-a-assinatura-do-siimob-3', {
    de: { x: 380, y: 280, width: 720, height: 300 },
    folga: 0
  });
  // Suspensa: o login do gestor mostra o que falta pagar.
  sql(`update a1_acesso set totp = null, reserva = default`);
  sql(
    `update a1_cob_assinaturas set situacao = 'bloqueado', dias_atraso = 12, bloqueado_pela_cobranca = true, bloqueado_em = now(), vencida_desde = current_date - 12`
  );
  sql(`update a1_tenants set status = 'suspended' where id = demo.t()`);
  p = await abrir('/login?empresa=vilanova', { semSessao: true, tela: { width: 1280, height: 880 } });
  await p.click('#en-perfis button[data-key=gestor]');
  await p.fill('#en-cpf', sql('select demo.cpf(1)'));
  await p.fill('#en-senha', 'manual123');
  await p.click('#en-btn-entrar');
  await p.waitForSelector('text=Faturas vencidas');
  await p.evaluate(() => document.activeElement?.blur());
  await foto(p, 'pagar-a-assinatura-do-siimob-4');
});
