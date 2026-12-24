// Entrar no sistema: login universal, login da empresa, senha esquecida e avisos do login.
const { palco } = require('../../ferramentas/palco');

// Uma marca só em volta de vários pontos (o campo com o rótulo dele).
const juntar = (...ls) => {
  const boundingBox = async () => {
    const c = [];
    for (const l of ls) c.push(await l.first().boundingBox());
    const x = Math.min(...c.map(b => b.x)) - 10;
    const y = Math.min(...c.map(b => b.y));
    return {
      x,
      y,
      width: Math.max(...c.map(b => b.x + b.width)) + 4 - x,
      height: Math.max(...c.map(b => b.y + b.height)) - y
    };
  };
  const eu = { count: async () => 1, nth: () => eu, isVisible: async () => true, boundingBox };
  return eu;
};
const campo = (p, id) =>
  juntar(
    p.locator(`label[for=${id}]`),
    p.locator('.en-campo, .form-group, .ac-campo').filter({ has: p.locator('#' + id) })
  );

palco('primeiros-passos', async ({ abrir, foto, calmo, sql }) => {
  const cpf = n => sql(`select demo.cpf(${n})`);
  const TELA = { width: 1280, height: 720 };
  // Aqui ninguém usa o código do celular ainda.
  sql('update a1_acesso set totp = null, reserva = default');

  // ── Entrar pelo endereço geral ─────────────────────────────────────────────
  let p = await abrir('/login', { semSessao: true, tela: TELA });
  await p.fill('#en-empresa', 'vilanova');
  await foto(p, 'entrar-no-sistema-1', {
    marcas: [
      { em: campo(p, 'en-empresa'), n: 1 },
      { em: '#en-btn-empresa', n: 2 }
    ]
  });
  await p.click('#en-btn-empresa');
  await p.waitForSelector('#en-perfis button');
  await foto(p, 'entrar-no-sistema-2', { marcas: ['#en-perfis button[data-key=gestor]'] });
  await p.click('#en-perfis button[data-key=gestor]');
  await p.fill('#en-cpf', cpf(1));
  await p.fill('#en-senha', 'manual123');
  await foto(p, 'entrar-no-sistema-3', {
    marcas: [
      { em: campo(p, 'en-cpf'), n: 1 },
      { em: campo(p, 'en-senha'), n: 2 },
      { em: '#en-btn-entrar', n: 3 }
    ]
  });
  await p.click('#en-btn-entrar');
  await p.waitForURL('**/vilanova/geral');
  await calmo(p, 900);
  // Quem já entrou neste navegador vê a conta pronta.
  await p.goto('https://siimob.com/login');
  await calmo(p, 600);
  await foto(p, 'entrar-no-sistema-4', { marcas: ['.en-sessao'] });

  // ── Entrar pelo endereço da empresa ────────────────────────────────────────
  p = await abrir('login', { semSessao: true, tela: TELA });
  await foto(p, 'entrar-pelo-endereco-da-empresa-1', { marcas: ['.panel-card.corretor'] });
  await p.click('.panel-card.corretor');
  await p.fill('#cpf', cpf(20));
  await p.fill('#password', 'manual123');
  await foto(p, 'entrar-pelo-endereco-da-empresa-2', {
    marcas: [
      { em: juntar(p.locator('.form-group').filter({ has: p.locator('#cpf') })), n: 1 },
      { em: juntar(p.locator('.form-group').filter({ has: p.locator('#password') })), n: 2 },
      { em: '#btn-login', n: 3 }
    ]
  });

  // ── Esqueci a senha ────────────────────────────────────────────────────────
  p = await abrir('/login?empresa=vilanova', {
    semSessao: true,
    tela: TELA,
    funcoes: { 'acesso-conta': () => ({ ok: true }) }
  });
  await p.click('#en-perfis button[data-key=gestor]');
  await foto(p, 'recuperar-a-senha-1', { marcas: ['[data-acao=enEsqueci]'] });
  await p.click('[data-acao=enEsqueci]');
  await p.fill('#ac-cpf', cpf(1));
  await foto(p, 'recuperar-a-senha-2', { de: 'dialog.ac', folga: 30, marcas: ['dialog.ac .ac-btn'] });
  await p.click('dialog.ac .ac-btn');
  await p.waitForSelector('text=Confira o seu e-mail');
  await foto(p, 'recuperar-a-senha-3', { de: 'dialog.ac', folga: 30 });

  // O link do e-mail: o banco gera, aqui só se lê o que iria na mensagem.
  const token = JSON.parse(sql(`select a1_senha_pedir('vilanova', demo.cpf(1), 'manual')`)).token;
  p = await abrir('/redefinir-senha#' + token, {
    semSessao: true,
    tela: TELA,
    funcoes: {
      'acesso-conta': b =>
        JSON.parse(sql(`select a1_senha_trocar('${b.token}', '${b.senha}')`)).ok
          ? { ok: true, empresa: 'vilanova' }
          : { error: 'falhou' }
    }
  });
  await p.waitForSelector('input[type=password]');
  await p.fill('#rs-senha', 'nova-senha-2026');
  await p.fill('#rs-repete', 'nova-senha-2026');
  await foto(p, 'recuperar-a-senha-4', {
    de: { x: 340, y: 110, width: 600, height: 500 },
    folga: 0,
    marcas: [
      { em: campo(p, 'rs-senha'), n: 1 },
      { em: campo(p, 'rs-repete'), n: 2 },
      { em: '#rs-btn', n: 3 }
    ]
  });
  await p.click('#rs-btn');
  await p.waitForSelector('text=Senha trocada');
  await foto(p, 'recuperar-a-senha-5', {
    de: { x: 340, y: 210, width: 600, height: 300 },
    folga: 0,
    marcas: ['#rs-ir']
  });

  // ── Avisos do login ────────────────────────────────────────────────────────
  p = await abrir('/login?empresa=vilanova&motivo=outro_acesso', {
    semSessao: true,
    tela: { width: 1280, height: 840 }
  });
  await foto(p, 'acesso-em-um-aparelho-por-vez-1', { marcas: ['#en-aviso'] });
  sql(`update a1_tenants set max_users = 5 where id = demo.t()`);
  sql(
    `insert into a1_presence (user_key, tenant_id, name, role, last_seen) select demo.t() || '::' || id, demo.t(), name, 'partner', now() from a1_partners where tenant_id = demo.t() and password_hash is not null and name <> 'Camila Rocha' limit 5 on conflict (user_key) do update set last_seen = now()`
  );
  p = await abrir('/login?empresa=vilanova', { semSessao: true, tela: TELA });
  await p.click('#en-perfis button[data-key=corretor]');
  await p.fill('#en-cpf', cpf(20));
  await p.fill('#en-senha', 'manual123');
  await p.click('#en-btn-entrar');
  await p.waitForSelector('#en-erro-senha:not([hidden])');
  await p.evaluate(() => document.activeElement?.blur());
  await foto(p, 'acesso-em-um-aparelho-por-vez-2', { marcas: ['#en-erro-senha'] });
});
