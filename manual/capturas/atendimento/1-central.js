// Central de atendimento: lista, conversa, modelo aprovado, qualificar, distribuir, desqualificar e a visão do corretor.
process.env.LANGUAGE = 'pt_BR'; // datas do navegador em português
const { palco } = require('../../ferramentas/palco');

palco('atendimento', async ({ abrir, foto: tirar, calmo, sql }) => {
  const TELA = { width: 1480, height: 800 };
  const foto = async (p, ...resto) => {
    await p.mouse.move(700, 3);
    await tirar(p, ...resto);
  };
  const at = n => sql(`select demo.id('at-${n}')`);
  const quem = n => `demo.id('at-${n}')`;
  const MODELOS = [
    {
      nome: 'retomar_contato',
      idioma: 'pt_BR',
      status: 'APPROVED',
      suportado: true,
      variaveis: 2,
      corpo: 'Olá, {{1}}! Aqui é da Vila Nova Imóveis. A tabela do {{2}} foi atualizada. Posso te enviar?',
      cabecalho: '',
      rodape: 'Responda SAIR para não receber mais.'
    },
    {
      nome: 'lembrete_visita',
      idioma: 'pt_BR',
      status: 'APPROVED',
      suportado: true,
      variaveis: 1,
      corpo: 'Oi, {{1}}! Sua visita está confirmada. Até breve!',
      cabecalho: '',
      rodape: ''
    }
  ];
  // Faz o papel do WhatsApp: grava a mensagem com a marca de enviada.
  const funcoes = {
    'atendimento-conectores': b => {
      if (b.action === 'wa_modelos') return { ok: true, modelos: MODELOS };
      const texto = b.modelo
        ? MODELOS.find(m => m.nome === b.modelo.nome).corpo.replace(
            /\{\{(\d)\}\}/g,
            (x, n) => b.parametros[n - 1]
          )
        : b.anexo
          ? `📎 ${b.anexo.nome}${b.texto ? '\n' + b.texto : ''}`
          : b.texto;
      if (texto)
        sql(`insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo, externo, canal, entrega)
          values (demo.t(), '${b.atendimento_id}', 'atendente', 'Helena Duarte', 'mensagem', $x$${texto}$x$, md5(random()::text), 'oficial', 'enviada');
          update a1_atendimentos set ultima_em = now(), pendente = false, ultima_previa = left($x$${texto}$x$, 140) where id = '${b.atendimento_id}'`);
      return { ok: true };
    }
  };
  const ver = (n, opc = {}) => abrir('atendimento/' + at(n), { tela: TELA, funcoes, ...opc });

  sql('select demo.relogio_atendimento()');
  // Sem o WhatsApp da empresa ligado
  let p = await ver('Murilo Antunes');
  await p.fill('#at-texto', 'Oi, Murilo! Recebi seu interesse no Residencial Farol. Posso te ligar?');
  await foto(p, 'responder-um-lead-3', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: ['#at-compor-aviso']
  });

  sql(`insert into a1_wa_oficial (tenant_id, channel_id, status, numero, channel_token, conectado_em) values (demo.t(), gen_random_uuid()::text, 'active', '5598900009000', 'demonstracao-manual', now());
       insert into a1_whatsapp_conexoes (tenant_id, instancia, estado, numero, webhook_token_hash, conectado_em) values (demo.t(), 'vilanova-demo', 'conectado', '5598900009001', repeat('a', 64), now());
       insert into a1_elia_config (tenant_id, config, flow, enabled) values (demo.t(), '{"canais":["whatsapp"]}', '[{"id":"a"}]', true)`);

  p = await ver('Lívia Monteiro');
  await foto(p, 'conhecer-a-central-1', {
    marcas: [
      { em: '#at-abas', n: 1 },
      { em: '#at-itens .at-item', n: 2 },
      { em: '#at-msgs', n: 3 },
      { em: '#at-compor', n: 4 },
      { em: '#at-lead', n: 5 }
    ]
  });
  await foto(p, 'conhecer-a-central-2', {
    de: ['.at-lista'],
    folga: 6,
    marcas: [
      { em: '#at-busca', n: 1 },
      { em: '#at-elia', n: 2 },
      { em: '#at-humano', n: 3 },
      { em: '#at-abas', n: 4 }
    ]
  });

  // Responder
  await p.fill('#at-texto', 'Pode sim, Lívia! Sábado às 9h30 fica bom?');
  await foto(p, 'responder-um-lead-1', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: [
      { em: '#at-texto', n: 1 },
      { em: '#at-enviar', n: 2 }
    ]
  });
  await p.click('#at-enviar');
  await calmo(p, 900);
  await foto(p, 'responder-um-lead-2', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: [p.locator('.at-msg').last()]
  });
  await foto(p, 'enviar-um-arquivo-1', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: ['#at-compor-clipe']
  });
  await p.setInputFiles('#at-arquivo', {
    name: 'planta-2-quartos.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%fim')
  });
  await calmo(p, 900);
  await foto(p, 'enviar-um-arquivo-2', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: [p.locator('.at-msg').last()]
  });
  // Nota interna
  await p.click('[data-acao=atTipo][data-tipo=nota]');
  await p.fill('#at-texto', 'Confirmou sábado de manhã. Avisar o corretor que ela vem com o marido.');
  await foto(p, 'escrever-uma-nota-interna-1', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: [
      { em: '[data-acao=atTipo][data-tipo=nota]', n: 1 },
      { em: '#at-texto', n: 2 },
      { em: '#at-enviar', n: 3 }
    ]
  });
  await p.click('#at-enviar');
  await calmo(p, 900);
  await foto(p, 'escrever-uma-nota-interna-2', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: [p.locator('.at-msg.at-nota').last()]
  });

  // Entregas
  sql(`select demo.fala('Rogério Pacheco','Helena Duarte','Segue a planta do 3 quartos com varanda.',6,'entregue'), demo.fala('Rogério Pacheco','Helena Duarte','Consigo te mostrar o decorado amanhã.',4,'enviada'), demo.fala('Rogério Pacheco','Helena Duarte','Qual o melhor horário para você?',2,'falhou');
       update a1_atendimento_mensagens set entrega = 'lida' where atendimento_id = ${quem('Rogério Pacheco')} and corpo like 'Boa tarde, Rogério%'`);
  p = await ver('Rogério Pacheco');
  await foto(p, 'saber-se-a-mensagem-chegou-1', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: await p.locator('.at-sai .at-vistos').all()
  });

  // Janela de 24 h e modelo
  p = await ver('Lívia Monteiro');
  await foto(p, 'responder-depois-de-24-horas-1', {
    de: ['#at-compor'],
    folga: 6,
    marcas: ['#at-compor-aviso']
  });
  p = await ver('Paula Furtado');
  await foto(p, 'responder-depois-de-24-horas-2', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: [
      { em: '#at-compor-aviso', n: 1 },
      { em: '#at-chat-modelo', n: 2 }
    ]
  });
  await p.click('#at-chat-modelo');
  await calmo(p, 700);
  await p.locator('#at-modelo-vars input').nth(1).fill('Residencial Farol');
  await calmo(p, 300);
  await foto(p, 'responder-depois-de-24-horas-3', {
    de: '#at-modelo',
    folga: 26,
    marcas: [
      { em: '#at-modelo-escolha', n: 1 },
      { em: '#at-modelo-vars', n: 2 },
      { em: '#at-modelo-previa', n: 3 }
    ]
  });
  await p.locator('#at-modelo button:has-text("Enviar")').last().click();
  await calmo(p, 900);
  await foto(p, 'responder-depois-de-24-horas-4', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: [p.locator('.at-msg').last()]
  });

  // Qualificar
  p = await ver('Lívia Monteiro');
  for (const [k, v] of Object.entries({
    renda: 'R$ 7.200',
    cidade: 'São Luís',
    tipo_imovel: 'Apartamento',
    quartos: '2',
    orcamento: 'Até R$ 300 mil',
    prazo: '6 meses'
  }))
    await p.fill(`[data-qual=${k}]`, v);
  await p.locator('[data-qual=renda]').scrollIntoViewIfNeeded();
  await p.evaluate(() => document.querySelector('[data-acao=atQualSalvar]').scrollIntoView({ block: 'end' }));
  await foto(p, 'qualificar-um-lead-na-central-1', {
    de: '#at-lead',
    folga: 6,
    marcas: ['[data-acao=atQualSalvar]']
  });
  await p.click('[data-acao=atQualSalvar]');
  await calmo(p, 900);
  await p.evaluate(() => (document.querySelector('#at-lead').scrollTop = 1e5));
  await foto(p, 'qualificar-um-lead-na-central-2', { de: '#at-lead', folga: 6 });

  // Distribuir
  p = await ver('Lívia Monteiro');
  await foto(p, 'vincular-o-lead-a-um-corretor-1', {
    marcas: [
      { em: '#at-lead [data-acao=atDistribuir]', n: 1 },
      { em: '.at-proximo', n: 2 }
    ]
  });
  await p.click('#at-lead [data-acao=atDistribuir]');
  await p.selectOption('#at-escolher-corretor', { index: 1 });
  await foto(p, 'vincular-o-lead-a-um-corretor-2', {
    de: '#at-vincular',
    folga: 26,
    marcas: [
      { em: '#at-escolher-corretor', n: 1 },
      { em: '#at-vincular button:has-text("Confirmar")', n: 2 }
    ]
  });
  await p.locator('#at-vincular button:has-text("Confirmar")').click();
  await calmo(p, 1200);
  await foto(p, 'vincular-o-lead-a-um-corretor-3');

  // Trocar de corretor
  p = await ver('Eduardo Vilar');
  await foto(p, 'trocar-o-corretor-de-uma-conversa-1', { marcas: ['#at-chat-vincular'] });
  await p.click('#at-chat-vincular');
  await p.selectOption('#at-escolher-corretor', { label: 'Thiago Barros' });
  await foto(p, 'trocar-o-corretor-de-uma-conversa-2', {
    de: '#at-vincular',
    folga: 26,
    marcas: [
      { em: '#at-escolher-corretor', n: 1 },
      { em: '#at-vincular button:has-text("Confirmar")', n: 2 }
    ]
  });
  await p.locator('#at-vincular button:has-text("Confirmar")').click();
  await calmo(p, 1200);
  await foto(p, 'trocar-o-corretor-de-uma-conversa-3', { de: ['#at-chat', '#at-lead'], folga: 4 });

  // Desqualificar
  p = await ver('Tainá Rezende');
  await p.click('[data-acao=atDesqualificar]');
  await p.selectOption('#at-motivo', { label: 'Sem interesse no momento' });
  await p.fill('#at-obs', 'Só vai procurar no ano que vem.');
  await foto(p, 'desqualificar-um-lead-1', {
    de: '#at-lead',
    folga: 6,
    marcas: [
      { em: '[data-acao=atDesqualificar]', n: 1 },
      { em: '#at-motivo', n: 2 },
      { em: '[data-acao=atConfirmarDesq]', n: 3 }
    ]
  });
  await p.click('[data-acao=atConfirmarDesq]');
  await calmo(p, 1200);
  await p
    .click('[data-acao=atAba][data-aba=encerrada]')
    .catch(() => p.locator('#at-abas button', { hasText: 'Encerradas' }).click());
  await calmo(p, 400);
  await foto(p, 'desqualificar-um-lead-2');

  // ELIA na conversa
  p = await ver('Murilo Antunes');
  sql(`select demo.fala('Murilo Antunes','lead','Quais as condições para primeiro imóvel?',1)`);
  p = await ver('Murilo Antunes');
  await foto(p, 'passar-uma-conversa-para-a-elia-1', {
    de: ['#at-chat-cab', '#at-compor'],
    folga: 4,
    marcas: ['#at-chat-elia']
  });
  await p.click('#at-chat-elia');
  await calmo(p, 1200);
  await foto(p, 'passar-uma-conversa-para-a-elia-2');
  p = await ver('Bruna Castilho');
  await foto(p, 'passar-uma-conversa-para-a-elia-3', {
    marcas: [
      { em: '#at-elia', n: 1 },
      { em: '#at-chat-elia', n: 2 }
    ]
  });
});
