// O corretor na Central, o primeiro contato, a roleta, o prazo e o repasse.
process.env.LANGUAGE = 'pt_BR'; // datas do navegador em português
const { palco } = require('../../ferramentas/palco');

palco('atendimento', async ({ abrir, foto: tirar, calmo, sql }) => {
  const TELA = { width: 1480, height: 800 };
  const foto = async (p, ...resto) => {
    await p.mouse.move(700, 3);
    await tirar(p, ...resto);
  };
  const at = n => sql(`select demo.id('at-${n}')`);

  sql('select demo.relogio_atendimento()');
  let p = await abrir('atendimento/' + at('Samuel Coutinho'), { como: 'camila', tela: TELA });
  await foto(p, 'atender-como-corretor-1', {
    marcas: [
      { em: '#at-prazo', n: 1 },
      { em: '#at-itens .at-item', n: 2 },
      { em: '.at-contato', n: 3 }
    ]
  });
  await foto(p, 'registrar-o-primeiro-contato-1', { de: '#at-lead', folga: 6, marcas: ['.at-contato'] });
  await p.click('[data-acao=atContato][data-meio=ligacao]');
  await calmo(p, 1200);
  await foto(p, 'registrar-o-primeiro-contato-2');
  p = await abrir('atendimento/' + at('Cíntia Moura'), { como: 'camila', tela: TELA });
  await foto(p, 'atender-como-corretor-2', { de: ['#at-chat', '#at-lead'], folga: 4 });

  // Roleta
  // Só a lista: a tela tem muito espaço vazio à direita.
  const lista = async p => {
    const l = await p.locator('#roleta-corpo .roleta-lista').first().boundingBox();
    const c = await p.locator('#roleta-corpo .roleta-card').boundingBox();
    return { x: l.x, y: c.y, width: l.width, height: c.height };
  };
  p = await abrir('configuracoes/leads/roleta', { tela: { width: 1280, height: 860 } });
  await foto(p, 'configurar-a-roleta-1', {
    de: await lista(p),
    folga: 20,
    marcas: [
      { em: '#roleta-corpo .roleta-item', n: 1 },
      { em: '.roleta-vez', n: 2 }
    ]
  });
  await p.locator('.roleta-item', { hasText: 'Thiago Barros' }).locator('input').check();
  await p.locator('.roleta-item', { hasText: 'Thiago Barros' }).locator('[data-acao=roletaSubir]').click();
  await calmo(p, 200);
  await foto(p, 'configurar-a-roleta-2', {
    de: await lista(p),
    folga: 20,
    marcas: [
      { em: p.locator('.roleta-item', { hasText: 'Thiago Barros' }).locator('input'), n: 1 },
      { em: p.locator('.roleta-item', { hasText: 'Thiago Barros' }).locator('.roleta-mover'), n: 2 },
      { em: '[data-acao=roletaSalvar]', n: 3 }
    ]
  });
  await p.click('[data-acao=roletaSalvar]');
  await calmo(p, 900);
  await foto(p, 'configurar-a-roleta-3', { de: await lista(p), folga: 20 });

  // Prazo
  await p.selectOption('#prazo-min', { label: '15 min' }).catch(() => p.selectOption('#prazo-min', '15'));
  await p.check('#prazo-horario');
  await p.check('#prazo-dia-6').catch(() => {});
  await p.locator('.prazo-card').scrollIntoViewIfNeeded();
  await p.evaluate(() => document.querySelector('.prazo-card').scrollIntoView({ block: 'center' }));
  await foto(p, 'cobrar-prazo-do-primeiro-contato-1', {
    de: '.prazo-card',
    folga: 14,
    marcas: [
      { em: '.prazo-liga', n: 1 },
      { em: '#prazo-min', n: 2 },
      { em: '.prazo-card fieldset', n: 3 },
      { em: '.prazo-horario', n: 4 },
      { em: '[data-acao=prazoSalvar]', n: 5 }
    ]
  });
  await p.click('[data-acao=prazoSalvar]');
  await calmo(p, 700);

  // O repasse sozinho: a rotina de minuto em minuto do sistema passa o lead vencido.
  p = await abrir('atendimento', { tela: TELA });
  await p.locator('#at-abas button', { hasText: 'Com corretor' }).click();
  await calmo(p, 400);
  await foto(p, 'acompanhar-os-prazos-1', {
    marcas: [
      { em: '#at-prazo', n: 1 },
      {
        em: p.locator('.at-item', { hasText: 'Daniela Furlan' }).getByText('para atender').locator('..'),
        n: 2
      }
    ]
  });
  sql(
    `update a1_lead_distribuicoes set distribuido_em = distribuido_em - interval '40 minutes', conta_de = conta_de - interval '40 minutes', prazo_em = now() - interval '1 minute' where atendimento_id = demo.id('at-Daniela Furlan') and estado = 'esperando'; select a1_prazo_rodar()`
  );
  p = await abrir('atendimento/' + at('Daniela Furlan'), { tela: TELA });
  await foto(p, 'acompanhar-os-prazos-2', { de: ['#at-chat', '#at-lead'], folga: 4 });
  p = await abrir('crm/dashboard', { tela: { width: 1480, height: 860 } });
  const cartao = p
    .locator('.sb-card', { has: p.locator('.sb-card-tit', { hasText: 'Primeiro contato' }) })
    .first();
  await cartao.scrollIntoViewIfNeeded();
  await foto(p, 'acompanhar-os-prazos-3', { de: cartao, folga: 12 });
});
