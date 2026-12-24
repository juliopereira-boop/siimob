// "Sugerir melhoria" e "Meu cadastro".
//
// A sugestão enviada por Configurações levava uma coluna que a tabela não tem. O
// banco recusava todas e a tela agradecia: nenhuma chegou ao superadmin. O dublê
// aqui recusa coluna desconhecida, como o PostgREST.
//
// "Meu cadastro" só abria dentro do Repasse. Noutro módulo levava ao painel e a
// pessoa tinha de clicar de novo; e o gestor caía numa janela que é de parceiro e
// não salva.
const { abrir, checa, resumo } = require('./comum');

const COLUNAS = ['tenant_id', 'tenant_name', 'author_name', 'author_role', 'title', 'description', 'status'];
const visivel = (p, id) => p.evaluate(i => !!document.getElementById(i)?.getClientRects().length, id);

(async () => {
  let todos = [];
  for (const recusa of [true, false]) {
    let enviado = null;
    const { b, p, erros } = await abrir('thecred/configuracoes', {
      antes: (url, metodo, corpo) => {
        if (!/a1_feedback/.test(url) || metodo !== 'POST') return undefined;
        enviado = JSON.parse(corpo);
        const estranha = Object.keys(enviado).find(k => !COLUNAS.includes(k));
        if (recusa || estranha) return { __status: 400, corpo: { message: 'column does not exist' } };
        return { __status: 201, corpo: [] };
      }
    });
    await p.evaluate(() => document.querySelector('[data-acao=openFeedbackModal]').click());
    await p.waitForTimeout(200);
    checa(
      'a janela abre no formulário, sem agradecer antes',
      (await visivel(p, 'feedback-form-wrap')) && !(await visivel(p, 'feedback-success-wrap'))
    );
    await p.fill('#fb-title', 'Exportar em Excel');
    await p.click('#fb-save-btn');
    await p.waitForTimeout(400);
    if (recusa)
      checa(
        'recusada pelo banco: não agradece e mantém o texto',
        !(await visivel(p, 'feedback-success-wrap')) &&
          (await p.inputValue('#fb-title')) === 'Exportar em Excel'
      );
    else {
      checa(
        'aceita: agradece no lugar do formulário',
        (await visivel(p, 'feedback-success-wrap')) && !(await visivel(p, 'feedback-form-wrap')),
        JSON.stringify(enviado)
      );
      checa(
        'e diz ao superadmin quem mandou',
        enviado.author_name === 'Julio' && enviado.tenant_name === 'thecred'
      );
    }
    // A recusa do dublê aparece no console: é o cenário, não defeito.
    todos = todos.concat(recusa ? erros.filter(e => !/400/.test(e)) : erros);
    await b.close();
  }

  {
    const { b, p, erros } = await abrir('thecred/geral');
    await p.click('#sb-avatar');
    const href = await p.getAttribute('.sb-pop .sb-menu-item:has-text("Meu cadastro")', 'href');
    checa(
      'gestor: Meu cadastro leva a Usuários Gestores, onde o dele se edita',
      href === '/thecred/configuracoes/usuarios/gestores',
      href
    );
    await b.close();
    todos = todos.concat(erros);
  }
  {
    const usuario = {
      id: 'p3',
      tenant_id: 't1',
      name: 'Corretor',
      role: 'partner',
      type: 'corretor',
      cpf: '11111111111',
      permissions: {}
    };
    const { b, p, erros } = await abrir('thecred/repasse?perfil=1', { usuario });
    await p.waitForTimeout(500);
    checa('parceiro vindo de outro módulo: a janela já abre', await visivel(p, 'modal-profile-bg'));
    checa('e recarregar não abre de novo', !/perfil=/.test(p.url()), p.url());
    checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);
    await b.close();
    todos = todos.concat(erros);
  }
  process.exit(resumo(todos) ? 1 : 0);
})();
