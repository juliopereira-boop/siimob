// Configurações: cadastros que não editavam nem excluíam, e textos que diziam
// o que não era.
//
// O que este arquivo prova:
//   - despachante, banco e cartório: editar (PATCH na linha certa, com os campos
//     preenchidos e o apagado indo como nulo), excluir com confirmação, recusa
//     por uso (23503) e recusa silenciosa da política (200 com zero linhas);
//   - Flags e a lista de documentos do Registro dizem que são só cadastro;
//   - Coordenadores: o texto do alto combina com o formulário, que dá acesso;
//   - Correspondentes: os acessos simultâneos são os do login, e não 999;
//   - senha nova em qualquer cadastro de pessoa pede 8 caracteres;
//   - rodapé das janelas à direita; permissões escritas como no catálogo;
//   - "Reservas ativas por CPF" não é dado pessoal e não fica embaçado.
const { abrir, checa, resumo } = require('./comum');

const gestor = (mais = {}) => ({
  id: 'u1',
  tenant_id: 't1',
  name: 'Julio',
  role: 'owner',
  cpf: '99999999999',
  ...mais
});
// Em produção a política nega a leitura de a1_tenants: volta vazio.
const semTenant = url => (/rest\/v1\/a1_tenants\?/.test(url) ? [] : undefined);

const escritas = (p, tabela, metodo) =>
  p.evaluate(
    ([t, m]) =>
      window.__POSTS
        .filter(x => x.url.includes('/a1_' + t) && x.m === m)
        .map(x => ({ url: x.url, corpo: x.body ? JSON.parse(x.body) : null })),
    [tabela, metodo]
  );
const avisos = p => p.textContent('#toast-wrap');
const abrirTela = async (p, tela) => {
  await p.evaluate(t => openCfgView(t), tela);
  await p.waitForTimeout(450);
};

(async () => {
  const todos = [];

  console.log('== Despachantes, bancos e cartórios ==');
  const CADASTROS = [
    {
      tela: 'despachantes',
      nome: 'Despachante',
      id: 'x1',
      lista: '#desp-list',
      titulo: ['#desp-title', 'despachante'],
      campo: '#desp-nome',
      apaga: ['#desp-tel', 'telefone', '11999999999']
    },
    {
      tela: 'bancos',
      nome: 'Banco',
      lista: '#bancos-list',
      titulo: ['#banco-title', 'banco'],
      campo: '#banco-nome',
      apaga: ['#banco-codigo', 'codigo', null]
    },
    {
      tela: 'cartorios',
      nome: 'Cartorio',
      id: 'k1',
      lista: '#cartorios-list',
      titulo: ['#cart-title', 'cartório'],
      campo: '#cart-nome',
      apaga: ['#cart-uf', 'uf', 'SP']
    }
  ];
  for (const c of CADASTROS) {
    // o banco responde ao DELETE conforme a vez: em uso, política, sucesso
    const respostas = [
      { __status: 409, corpo: { code: '23503', message: 'violates foreign key constraint' } },
      [],
      undefined
    ];
    const { b, p, erros } = await abrir('configuracoes.html', {
      antes: (url, metodo) =>
        metodo === 'DELETE' && url.includes('/a1_' + c.tela) ? respostas.shift() : undefined
    });
    await abrirTela(p, c.tela);
    const editar = `${c.lista} [data-acao="edit${c.nome}"]`;
    const excluir = `${c.lista} [data-acao="delete${c.nome}"]`;
    const id = await p.getAttribute(editar, 'data-id');
    await p.click(editar);
    // a janela põe o foco no nome 60 ms depois: sem esperar, o preenchimento
    // seguinte perderia o foco no meio
    await p.waitForTimeout(150);
    checa(
      `${c.tela}: editar abre a janela com o título e os dados`,
      (await p.textContent(c.titulo[0])) === `Editar ${c.titulo[1]}` &&
        (await p.inputValue(c.campo)).length > 3 &&
        (c.apaga[2] === null || (await p.inputValue(c.apaga[0])) === c.apaga[2]),
      await p.textContent(c.titulo[0]).catch(() => 'sem título')
    );
    await p.fill(c.campo, 'Nome corrigido');
    await p.fill(c.apaga[0], '');
    await p.click(`[data-acao="save${c.nome}"]`);
    await p.waitForTimeout(400);
    const w = (await escritas(p, c.tela, 'PATCH'))[0];
    checa(
      `${c.tela}: salva na própria linha, e o campo apagado vai como nulo`,
      w && w.url.includes(`id=eq.${id}`) && w.corpo.nome === 'Nome corrigido' && w.corpo[c.apaga[1]] === null,
      JSON.stringify(w)
    );
    checa(`${c.tela}: editar não cria outro`, (await escritas(p, c.tela, 'POST')).length === 0);

    await p.click(excluir);
    await p.waitForTimeout(300);
    checa(`${c.tela}: em uso, diz por que não exclui`, /já está em uso/.test(await avisos(p)));
    await p.click(excluir);
    await p.waitForTimeout(300);
    checa(
      `${c.tela}: zero linhas não vira "excluído"`,
      /Nada foi excluído/.test(await avisos(p)) && !/Cadastro excluído/.test(await avisos(p))
    );
    await p.click(excluir);
    await p.waitForTimeout(300);
    checa(`${c.tela}: livre, exclui`, /Cadastro excluído/.test(await avisos(p)));
    const apagados = await escritas(p, c.tela, 'DELETE');
    checa(
      `${c.tela}: sempre com o filtro da linha`,
      apagados.length === 3 && apagados.every(x => x.url.includes(`id=eq.${id}`))
    );
    await p.evaluate(() => (window.confirm = () => false));
    await p.click(excluir);
    await p.waitForTimeout(200);
    checa(`${c.tela}: sem confirmar, nada é apagado`, (await escritas(p, c.tela, 'DELETE')).length === 3);

    // depois de editar, "novo" abre limpo e cria
    await p.click(`#cfg-view-${c.tela} [data-acao^="open"]`);
    checa(
      `${c.tela}: novo abre limpo`,
      (await p.textContent(c.titulo[0])) === `Novo ${c.titulo[1]}` && (await p.inputValue(c.campo)) === ''
    );
    await p.fill(c.campo, 'Criado agora');
    await p.click(`[data-acao="save${c.nome}"]`);
    await p.waitForTimeout(300);
    const n = (await escritas(p, c.tela, 'POST'))[0];
    checa(
      `${c.tela}: o novo leva a empresa`,
      n && n.corpo.nome === 'Criado agora' && n.corpo.tenant_id === 't1',
      JSON.stringify(n)
    );
    checa(`${c.tela}: nenhum XSS`, (await p.evaluate(() => window.__XSS)) === 0);
    // o 409 foi de propósito
    todos.push(...erros.filter(e => !/409/.test(e)));
    await b.close();
  }

  console.log('\n== Textos que diziam o que não era ==');
  {
    const { b, p, erros } = await abrir('configuracoes.html', {
      modulos: ['PRE_ANALISE'],
      usuario: gestor({ max_users: 7 }),
      antes: semTenant
    });
    await abrirTela(p, 'flags');
    checa('flags: diz que é só cadastro', /só um cadastro/.test(await p.textContent('#cfg-view-flags')));
    await abrirTela(p, 'doctypes');
    checa('documentos do Repasse: sem o aviso', await p.isHidden('#dt-so-cadastro'));
    await p.click('#dt-mod-registro');
    checa(
      'documentos do Registro: avisa que não trava nada',
      (await p.isVisible('#dt-so-cadastro')) &&
        /não trava nenhum processo/.test(await p.textContent('#dt-so-cadastro'))
    );
    await p.click('#dt-mod-PRE_ANALISE');
    checa('documentos da Pré-análise: sem o aviso', await p.isHidden('#dt-so-cadastro'));

    const coord = await p.textContent('#cfg-view-coordenadores');
    checa(
      'coordenadores: entra se tiver CPF e senha',
      /Só entra no sistema se tiver CPF e senha/.test(coord) && !/Não tem acesso ao sistema/.test(coord)
    );
    await abrirTela(p, 'correspondentes');
    const conta = await p.textContent('#corr-user-counter');
    checa(
      'correspondentes: o limite é o do plano (7), e não 999',
      /· 7 acessos simultâneos/.test(conta) && !/999/.test(conta),
      conta
    );

    const tela = await p.evaluate(() => document.title + document.getElementById('cfg-hub')?.innerText);
    const html = await p.evaluate(() => document.title + document.body.textContent);
    checa(
      'nada de "Configuracoes", "conexoes" ou "Hash gerado" na tela',
      !/Configuracoes|conexoes|Hash gerado/.test(html) && /Configurações/.test(tela),
      (html.match(/.{20}(Configuracoes|conexoes|Hash gerado).{20}/) || [''])[0]
    );
    for (const [tipo, certo] of [
      ['agencia', 'Nova agência'],
      ['modalidade', 'Nova modalidade de imóvel'],
      ['convenio', 'Novo convênio']
    ]) {
      const t = await p.evaluate(x => {
        openSimples(x);
        const r = document.getElementById('simples-title').textContent;
        closeModal('modal-simples-bg');
        return r;
      }, tipo);
      checa(`janela de cadastro: "${certo}"`, t === certo, t);
    }

    console.log('\n== Janelas: rodapé e permissões ==');
    const rodapes = await p.evaluate(() =>
      [...document.querySelectorAll('.modal-bg')]
        .filter(m => [...m.querySelectorAll('.btn-ghost')].some(x => /^Cancelar$/.test(x.textContent.trim())))
        .map(m => {
          m.classList.remove('hidden');
          const botoes = [...m.querySelectorAll('button')].filter(x =>
            /^(Cancelar|Salvar.*|Cadastrar.*|Enviar.*)$/.test(x.textContent.trim())
          );
          const ultimo = botoes[botoes.length - 1].getBoundingClientRect();
          const caixa = m.querySelector('.modal').getBoundingClientRect();
          m.classList.add('hidden');
          return { id: m.id, folga: Math.round(caixa.right - ultimo.right) };
        })
    );
    checa(
      'os botões ficam à direita em todas as janelas',
      rodapes.length >= 11 && rodapes.every(r => r.folga >= 0 && r.folga < 40),
      JSON.stringify(rodapes.filter(r => r.folga >= 40))
    );
    await abrirTela(p, 'corretores');
    await p.click('#cfg-view-corretores [data-acao="openCorretor"]');
    await p.waitForTimeout(400);
    const perm = await p.evaluate(() => {
      const l = document.querySelector('#co-perm-caixas label.pf-item');
      const r = l.querySelector('.pf-rotulo');
      return { caixa: getComputedStyle(r).textTransform, letra: getComputedStyle(r).letterSpacing };
    });
    checa(
      'as permissões do cadastro saem como no catálogo, sem maiúsculas',
      perm.caixa === 'none' && perm.letra === 'normal',
      JSON.stringify(perm)
    );

    console.log('\n== Senha nova: 8 caracteres ==');
    const seteNaoPassa = async (nome, tabela) => {
      const t = await avisos(p);
      const n = await p.evaluate(
        t => window.__POSTS.filter(x => x.url.includes(t) && x.m !== 'GET').length,
        tabela
      );
      checa(`${nome}: sete caracteres não passam`, /ao menos 8 caracteres/.test(t) && n === 0, `${t} | ${n}`);
      await p.evaluate(() => (document.getElementById('toast-wrap').innerHTML = ''));
    };
    await p.fill('#co-name', 'Caio Novo');
    await p.fill('#co-cpf', '39053344705');
    await p.fill('#co-password', '1234567');
    await p.evaluate(() => saveCorretor());
    await p.waitForTimeout(300);
    await seteNaoPassa('corretor', '/a1_partners');
    await p.evaluate(() => closeModal('modal-corretor-bg'));

    await abrirTela(p, 'gestores');
    await p.click('#cfg-view-gestores [data-acao="openGestor"]');
    await p.fill('#ge-name', 'Gil');
    await p.fill('#ge-cpf', '39053344705');
    await p.fill('#ge-password', '1234567');
    await p.click('#modal-gestor-bg .modal-ftr .btn-primary');
    await p.waitForTimeout(300);
    await seteNaoPassa('gestor', '/a1_users');
    await p.evaluate(() => closeModal('modal-gestor-bg'));

    await abrirTela(p, 'correspondentes');
    await p.evaluate(() => openPartnerModal());
    await p.waitForTimeout(300);
    await p.fill('#pt-f-name', 'Rita');
    await p.evaluate(() => {
      const s = document.getElementById('pt-f-empresa');
      if (s.options.length < 2) s.add(new Option('CCA', 'ce1'));
      s.selectedIndex = s.options.length - 1;
    });
    await p.fill('#pt-f-password', '1234567');
    await p.click('#modal-partner-bg [data-acao="savePartner"]');
    await p.waitForTimeout(300);
    await seteNaoPassa('correspondente', '/a1_partners');

    checa('nenhum XSS', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  }

  console.log('\n== Acessos simultâneos: os outros casos ==');
  for (const [nome, max, certo] of [
    ['zero é sem limite', 0, /sem limite de acessos simultâneos/],
    ['plano sob medida sem teto', 999, /sem limite de acessos simultâneos/],
    ['login antigo, sem o número: não inventa', undefined, /^\d+ cadastrados?$/]
  ]) {
    const { b, p, erros } = await abrir('configuracoes.html', {
      usuario: gestor(max === undefined ? {} : { max_users: max }),
      antes: semTenant
    });
    await abrirTela(p, 'correspondentes');
    const t = (await p.textContent('#corr-user-counter')).trim();
    checa(nome, certo.test(t) && !/999/.test(t), t);
    todos.push(...erros);
    await b.close();
  }

  console.log('\n== Regras da reserva ==');
  {
    const { b, p, erros } = await abrir('thecred/configuracoes', { modulos: ['DISPOSICAO', 'PRE_ANALISE'] });
    await p.waitForTimeout(700);
    await p.click('#cfg-card-disp-regras');
    await p.waitForTimeout(700);
    checa(
      '"Reservas ativas por CPF" é número de regra: não fica embaçado',
      await p.evaluate(() => !document.getElementById('dcg-cpf').closest('.lgpd, .lgpd-campo'))
    );
    todos.push(...erros);
    await b.close();
  }

  process.exit(resumo(todos) ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
