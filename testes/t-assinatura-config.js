// Assinatura eletrônica em Configurações › Integrações e a volta da DocuSign.
// O que precisa valer está no topo de apoio-assinatura.js.
const { abrir, checa, fim, mundo, terminar, texto, XSS } = require('./apoio-assinatura');

const CONFIG = 'thecred/configuracoes#integracoes';

async function integracoes() {
  console.log('\nIntegrações: quem não tem não vê');
  {
    const e = mundo();
    const a = await abrir(CONFIG, { antes: e.antes });
    await a.p.waitForTimeout(600);
    checa('sem Comercial nem Locação o cartão não existe', (await a.p.locator('#ass-card').count()) === 0);
    checa('e nada é perguntado', e.fn.length === 0);
    await fim(a);
  }
  {
    const e = mundo();
    const a = await abrir(CONFIG, {
      antes: e.antes,
      modulos: ['COMERCIAL'],
      usuario: { id: 'p1', tenant_id: 't1', name: 'Corretor', role: 'partner', partner_type: 'corretor' }
    });
    await a.p.waitForTimeout(600);
    checa('para parceiro também não', (await a.p.locator('#ass-card').count()) === 0 && !e.fn.length);
    await fim(a);
  }

  console.log('\nIntegrações: conectar');
  const e = mundo();
  const a = await abrir(CONFIG, { antes: e.antes, modulos: ['LOCACAO'] });
  const { p } = a;
  await p.waitForSelector('[data-prov=clicksign] [data-acao=assCtAbrir]');
  checa('vale só com a Locação, e nasce não conectado', /Não conectado/.test(await texto(p, '#asc-selo')));
  checa(
    'DocuSign ainda não liberada: diz isso e não oferece botão',
    /Ainda não liberada/.test(await texto(p, '[data-prov=docusign]')) &&
      (await p.locator('[data-prov=docusign] button').count()) === 0
  );
  await p.click('[data-prov=clicksign] [data-acao=assCtAbrir]');
  checa('mostra onde achar a chave', /Gerar Access Token/.test(await texto(p, '[data-prov=clicksign]')));
  checa('o campo não mostra a chave', (await p.getAttribute('#asc-chave', 'type')) === 'password');
  await p.fill('#asc-chave', 'curta');
  await p.click('[data-acao=assCtConectar]');
  checa(
    'chave curta nem sai da tela',
    e.fez('conectar').length === 0 && /chave inteira/.test(await texto(p, '#asc-aviso'))
  );
  await p.fill('#asc-chave', 'chave-errada-1234567');
  await p.click('[data-acao=assCtConectar]');
  await p.waitForFunction(() => /não aceitou/.test(document.querySelector('#asc-aviso').textContent));
  checa(
    'chave recusada vira frase e o formulário continua aberto',
    (await p.locator('#asc-chave').count()) === 1
  );
  await p.fill('#asc-chave', 'chave-boa-1234567890');
  await p.selectOption('#asc-amb', 'teste');
  await p.click('[data-acao=assCtConectar]');
  await p.waitForFunction(() => /conectada/.test(document.querySelector('#asc-aviso').textContent));
  checa(
    'conectou com a chave e o ambiente certos',
    JSON.stringify(e.fez('conectar').pop()) ===
      JSON.stringify({
        provedor: 'clicksign',
        token: 'chave-boa-1234567890',
        ambiente: 'teste',
        acao: 'conectar'
      })
  );
  checa(
    'a linha mostra só o final e o ambiente',
    /chave final 7890, ambiente de teste, usada como padrão/.test(await texto(p, '[data-prov=clicksign]'))
  );
  checa('a chave não fica na página', !(await p.content()).includes('chave-boa'));
  await p.click('[data-prov=zapsign] [data-acao=assCtAbrir]');
  await p.fill('#asc-chave', 'chave-zap-0987654321');
  await p.click('[data-acao=assCtConectar]');
  await p.waitForSelector('[data-prov=zapsign] [data-acao=assCtPadrao]');
  await p.click('[data-prov=zapsign] [data-acao=assCtPadrao]');
  await p.waitForFunction(() => /padrão/.test(document.querySelector('[data-prov=zapsign] p').textContent));
  checa('troca a conta padrão', !/usada como padrão/.test(await texto(p, '[data-prov=clicksign]')));
  const perguntas = [];
  await p.exposeFunction('__guarda', t => perguntas.push(t));
  await p.evaluate(() => (window.confirm = t => (window.__guarda(t), true)));
  await p.click('[data-prov=clicksign] [data-acao=assCtDesligar]');
  await p.waitForFunction(() => /desconectada/.test(document.querySelector('#asc-aviso').textContent));
  checa(
    'desconectar avisa dos documentos em andamento',
    /2 documentos aguardando/.test(perguntas[0] || ''),
    perguntas[0]
  );
  await fim(a);

  console.log('\nIntegrações: problema e DocuSign');
  const f = mundo({
    docusign: true,
    urlDocusign: 'https://account.docusign.com.evil.com/x',
    contas: [
      {
        provedor: 'zapsign',
        ambiente: 'producao',
        conta: XSS,
        padrao: true,
        problema: 'plano_sem_api',
        abertas: 0
      }
    ]
  });
  const c = await abrir(CONFIG, { antes: f.antes, modulos: ['COMERCIAL'] });
  await c.p.waitForSelector('[data-acao=assCtDocusign]');
  checa(
    'conta com problema aparece no selo e diz o que fazer',
    /atenção/.test(await texto(c.p, '#asc-selo')) &&
      /plano desta conta/.test(await texto(c.p, '[data-prov=zapsign]'))
  );
  await c.p.click('[data-acao=assCtDocusign]');
  await c.p.waitForFunction(() => /inesperado/.test(document.querySelector('#asc-aviso').textContent));
  checa(
    'não sai do sistema para endereço que não é da DocuSign',
    new URL(c.p.url()).host.startsWith('localhost')
  );
  await fim(c);
}

async function volta() {
  console.log('\nVolta da DocuSign');
  const st = 'a'.repeat(64);
  for (const [q, espera] of [
    [`?code=bom&state=${st}`, /DocuSign conectada/],
    [`?code=ruim&state=${st}`, /autorização venceu/],
    ['?error=access_denied', /cancelada na DocuSign/],
    ['', /Não foi possível concluir/]
  ]) {
    const e = mundo();
    const a = await abrir('docusign-callback.html' + q, { antes: e.antes });
    await a.p.waitForFunction(() => !/Finalizando/.test(document.getElementById('message').textContent));
    const m = await texto(a.p, '#message');
    checa(`${q.slice(0, 12) || 'sem código'}: ${m.slice(0, 40)}`, espera.test(m), m);
    checa('o código sai do endereço', !a.p.url().includes('code='));
    if (q.includes('bom'))
      checa('código e estado foram para a função', e.fez('docusign_concluir')[0].state === st);
    await a.b.close();
  }
}

(async () => {
  await integracoes();
  await volta();
  terminar();
})();
