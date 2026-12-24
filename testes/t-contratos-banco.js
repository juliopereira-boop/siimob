// O que o banco passou a responder diferente, e o que a tela diz com isso.
//
// POR QUE ESTE ARQUIVO EXISTE
// A revisão de segurança de 23/12 mudou respostas: o login para de conferir a
// senha depois de dez erros; o parceiro não troca o próprio nome (a carteira é
// ligada pelo nome); corretor com nome repetido é recusado; e quem não é gestor
// não desenha funil. Sem tradução, a pessoa leria um código, ou nada.
const { chromium } = require('playwright');
const { abrir, checa, resumo } = require('./comum');
const BASE = 'http://localhost:' + (process.env.PORTA_TESTE || 8099);

const TENTATIVAS = 'Muitas tentativas. Aguarde 15 minutos ou peça ao gestor para redefinir a senha.';
const corretor = {
  id: 'pt1',
  tenant_id: 't1',
  name: 'Ana Corretora',
  role: 'partner',
  type: 'corretor',
  cpf: '11122233344',
  permissions: {}
};

(async () => {
  const b = await chromium.launch();

  console.log('== LOGIN TRAVADO POR TENTATIVAS ==');
  for (const [nome, caminho] of [
    ['login universal', '/login?empresa=thecred'],
    ['login da empresa', '/thecred/login']
  ]) {
    for (const quem of ['gestor', 'corretor']) {
      const p = await (await b.newContext()).newPage();
      const chamou = [];
      await p.route(/supabase\.co/, r => {
        const u = r.request().url();
        const json = d =>
          r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
        const f = /rpc\/(a1_login|a1_partner_login)/.exec(u);
        if (f) {
          chamou.push(f[1]);
          return json({ error: 'muitas_tentativas' });
        }
        if (/a1_public_tenant_info/.test(u)) return json({ modules: ['repasse', 'registro'] });
        return json([]);
      });
      await p.goto(BASE + caminho, { waitUntil: 'load' });
      await p.waitForTimeout(700);
      const universal = nome === 'login universal';
      await p
        .locator(universal ? '.en-perfil' : '#panels-container [data-acao]')
        .filter({ hasText: quem === 'gestor' ? /Gestor|Administra/i : /Corretor/i })
        .first()
        .click();
      await p.waitForTimeout(300);
      await p.fill(universal ? '#en-cpf' : '#cpf', '99999999999');
      await p.fill(universal ? '#en-senha' : '#password', 'qualquer');
      await p.press(universal ? '#en-senha' : '#password', 'Enter');
      await p.waitForTimeout(500);
      const t = await p.textContent(universal ? '#en-erro-senha' : '#error-box');
      checa(`${nome}, ${quem}: explica e diz o que fazer`, t.includes(TENTATIVAS), JSON.stringify(t));
      checa(
        `${nome}, ${quem}: pela função certa`,
        chamou.join() === (quem === 'gestor' ? 'a1_login' : 'a1_partner_login'),
        chamou.join()
      );
      await p.context().close();
    }
  }
  await b.close();

  console.log('\n== PERFIL DO PARCEIRO ==');
  {
    let resposta = true;
    const mandados = [];
    const { b, p } = await abrir('andamento.html', {
      usuario: corretor,
      antes: (url, m, corpo) => {
        if (url.includes('/rpc/a1_atualizar_meu_perfil')) {
          mandados.push(JSON.parse(corpo));
          return resposta;
        }
        if (m === 'GET' && url.includes('/a1_partners?id=eq.pt1'))
          return [{ name: 'Ana Corretora', email: 'a@x.com', cpf: '11122233344', phone: '', extra: {} }];
        return undefined;
      }
    });
    const salvar = async senha => {
      await p.fill('#prof-password', senha);
      await p.click('#prof-save-btn');
      await p.waitForTimeout(400);
      return p.textContent('#prof-err');
    };
    await p.evaluate(() => openProfile());
    await p.waitForTimeout(400);
    checa('o nome aparece e não se edita', await p.locator('#prof-name').isDisabled());
    checa(
      'com a dica de quem corrige',
      /Para corrigir o nome, fale com o gestor/.test(await p.textContent('#modal-profile-bg'))
    );
    // A mesma regra da recuperação de senha: oito.
    checa('senha de sete não passa', /8 caracteres/.test(await salvar('1234567')) && mandados.length === 0);
    resposta = { __status: 400, corpo: { message: 'nome_so_o_gestor_altera' } };
    checa(
      'a recusa do nome vem em português',
      (await salvar('12345678')) === 'Para corrigir o nome, fale com o gestor.'
    );
    resposta = true;
    await salvar('12345678');
    checa('com oito, salva', mandados.length === 2 && mandados[1].p_nome === 'Ana Corretora');
    checa(
      'e avisa que os outros aparelhos vão pedir a senha',
      /outros aparelhos/.test(await p.evaluate(() => document.body.innerText))
    );
    await b.close();
  }

  console.log('\n== CORRETOR COM NOME REPETIDO ==');
  {
    const motivo =
      'Já existe um corretor ativo com o nome "Ana". Use o nome completo: a carteira de cada um é ligada pelo nome.';
    const { b, p } = await abrir('configuracoes.html', {
      antes: (url, m) =>
        m === 'POST' && /\/a1_partners/.test(url)
          ? { __status: 400, corpo: { code: '23514', message: motivo } }
          : undefined
    });
    await p.evaluate(() => openCorretor(null));
    await p.waitForTimeout(500);
    await p.evaluate(() => {
      document.getElementById('co-name').value = 'Ana';
      document.getElementById('co-cpf').value = '12345678909';
      document.getElementById('co-password').value = 'segredo1';
      return saveCorretor();
    });
    await p.waitForTimeout(400);
    checa(
      'Configurações mostra a frase do banco',
      (await p.evaluate(() => document.body.innerText)).includes(motivo)
    );
    await b.close();
  }

  console.log('\n== FUNIL VAZIO DE LEADS ==');
  for (const [nome, usuario, resposta, semeia] of [
    ['gestor, sem etapa nenhuma', null, [], true],
    ['corretor, sem etapa nenhuma', corretor, [], false],
    ['gestor, banco fora do ar', null, { __status: 503, corpo: {} }, false]
  ]) {
    const gravou = [];
    const { b } = await abrir('crm.html', {
      modulos: ['crm'],
      usuario,
      antes: (url, m) => {
        if (!url.includes('/rest/v1/a1_stages')) return undefined;
        if (m === 'POST') {
          gravou.push(url);
          return [];
        }
        return url.includes('module_key=eq.crm') ? resposta : undefined;
      }
    });
    checa(`${nome}: ${semeia ? 'cria o funil padrão' : 'não tenta criar'}`, gravou.length > 0 === semeia);
    await b.close();
  }
  process.exit(resumo([]) ? 1 : 0);
})();
