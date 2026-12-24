// A conta da pessoa: menu, e-mail de recuperação, verificação em duas etapas e Meu cadastro.
const { palco } = require('../../ferramentas/palco');

palco('primeiros-passos', async ({ abrir, foto, calmo, sql }) => {
  const TELA = { width: 1280, height: 760 };
  sql('update a1_acesso set totp = null, reserva = default');
  const menu = async (p, item) => {
    await p.click('#sb-avatar');
    if (item) await p.locator('.sb-pop, #sb-pop').getByText(item, { exact: true }).click();
  };
  const codigoDoApp = (coluna, cpf) =>
    sql(
      `select a1_sa_totp_codigo(${coluna}, a1_sa_passo_agora()) from a1_acesso where tenant_id = demo.t() and cpf = demo.cpf(${cpf})`
    );

  // ── E-mail de recuperação ──────────────────────────────────────────────────
  sql(`delete from a1_acesso where cpf = demo.cpf(20)`);
  const conta = b => {
    if (b.acao === 'email_confirmar')
      sql(
        `insert into a1_acesso (tenant_id, cpf, email, email_em) values (demo.t(), demo.cpf(20), 'camila@vilanova.exemplo.com', now())`
      );
    return { ok: true };
  };
  let p = await abrir('geral', { como: 'camila', tela: TELA, funcoes: { 'acesso-conta': conta } });
  await p.waitForSelector('.ac-lembrete', { timeout: 9000 });
  await foto(p, 'confirmar-email-de-recuperacao-1', { marcas: ['.ac-lembrete [data-acao=acLembreteSim]'] });
  await p.click('[data-acao=acLembreteNao]');
  await menu(p, 'Segurança da conta');
  await p.waitForSelector('[data-acao=acEmail]');
  await foto(p, 'confirmar-email-de-recuperacao-2', {
    de: 'dialog.ac',
    folga: 30,
    marcas: ['[data-acao=acEmail]']
  });
  await p.click('[data-acao=acEmail]');
  await p.fill('#ac-email', 'camila@vilanova.exemplo.com');
  await p.fill('#ac-senha', 'manual123');
  await foto(p, 'confirmar-email-de-recuperacao-3', {
    de: 'dialog.ac',
    folga: 30,
    marcas: ['dialog.ac .ac-btn']
  });
  await p.click('dialog.ac .ac-btn');
  await p.fill('#ac-codigo', '418 902');
  await foto(p, 'confirmar-email-de-recuperacao-4', { de: 'dialog.ac', folga: 30, marcas: ['#ac-codigo'] });
  await p.click('dialog.ac .ac-btn');
  await p.waitForSelector('text=E-mail de recuperação confirmado.');
  await foto(p, 'confirmar-email-de-recuperacao-5', { de: 'dialog.ac', folga: 30 });

  // ── Ligar a verificação em duas etapas ─────────────────────────────────────
  p = await abrir('geral');
  await menu(p);
  await foto(p, 'ligar-verificacao-em-duas-etapas-1', {
    de: { x: 900, y: 0, width: 580, height: 420 },
    folga: 0,
    marcas: [
      { em: '#sb-avatar', n: 1 },
      { em: p.locator('#sb-pop').getByText('Segurança da conta', { exact: true }), n: 2 }
    ]
  });
  await p.locator('#sb-pop').getByText('Segurança da conta', { exact: true }).click();
  await p.click('[data-acao=acLigar]');
  await p.fill('#ac-senha', 'manual123');
  await p.click('dialog.ac .ac-btn');
  await p.waitForSelector('.ac-qr svg');
  await p.fill('#ac-codigo', codigoDoApp('totp_novo', 1));
  await foto(p, 'ligar-verificacao-em-duas-etapas-2', {
    de: 'dialog.ac',
    folga: 24,
    marcas: [
      { em: '.ac-qr', n: 1 },
      { em: '#ac-codigo', n: 2 }
    ]
  });
  await p.click('dialog.ac .ac-btn');
  await p.waitForSelector('.ac-reserva');
  await foto(p, 'ligar-verificacao-em-duas-etapas-3', {
    de: 'dialog.ac',
    folga: 24,
    marcas: ['dialog.ac a[download]']
  });
  await p.click('dialog.ac .ac-btn');
  await p.waitForSelector('text=Verificação em duas etapas ligada.');
  await foto(p, 'ligar-verificacao-em-duas-etapas-4', { de: 'dialog.ac', folga: 24 });

  // ── Entrar com o código, e trocar os códigos ou desligar ───────────────────
  await p.click('[data-acao=acReserva]');
  await foto(p, 'usar-codigos-de-reserva-2', { de: 'dialog.ac', folga: 24 });
  p = await abrir('/login?empresa=vilanova', { semSessao: true, tela: TELA });
  await p.click('#en-perfis button[data-key=gestor]');
  await p.fill('#en-cpf', sql('select demo.cpf(1)'));
  await p.fill('#en-senha', 'manual123');
  await p.click('#en-btn-entrar');
  await p.waitForSelector('#ac-codigo');
  await p.fill('#ac-codigo', '305 771');
  await foto(p, 'usar-codigos-de-reserva-1', { de: 'dialog.ac', folga: 30, marcas: ['#ac-codigo'] });

  // ── Meu cadastro ───────────────────────────────────────────────────────────
  p = await abrir('repasse/andamento', { como: 'camila', tela: TELA });
  await menu(p);
  const item = p.locator('#sb-pop').getByText('Meu cadastro', { exact: true });
  await foto(p, 'atualizar-meu-cadastro-1', {
    de: { x: 700, y: 0, width: 580, height: 420 },
    folga: 0,
    marcas: [
      { em: '#sb-avatar', n: 1 },
      { em: item, n: 2 }
    ]
  });
  await item.click();
  await p.waitForSelector('#modal-profile-bg:not(.hidden)');
  await calmo(p);
  await foto(p, 'atualizar-meu-cadastro-2', {
    de: '#modal-profile-bg .modal',
    folga: 24,
    marcas: [
      { em: p.locator('#modal-profile-bg .form-group').filter({ has: p.locator('#prof-phone') }), n: 1 },
      { em: p.locator('#modal-profile-bg .form-group').filter({ has: p.locator('#prof-password') }), n: 2 },
      { em: '#prof-save-btn', n: 3 }
    ]
  });
  await p.fill('#prof-phone', '(98) 90000-0120');
  await p.click('#prof-save-btn');
  await calmo(p, 900);
  if (!sql(`select phone from a1_partners where cpf = demo.cpf(20)`).includes('0120'))
    throw new Error('Meu cadastro não salvou');
});
