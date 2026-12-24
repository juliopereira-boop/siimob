// Venda › "+ Nova Venda" (venda avulsa). O botão aparecia com a regra ligada e o
// clique não fazia nada: a janela existia no HTML e ninguém a abria.
const { abrir, checa, resumo } = require('./comum');

const LIGADA = [{ key: 'geral', value: '{"criar_venda_avulsa":true}' }];
const cenario = (extra = () => undefined) => ({
  modulos: ['COMERCIAL'],
  antes: (url, metodo, corpo) => {
    if (/a1_config\?/.test(url) && /key=eq\.geral/.test(url)) return LIGADA;
    return extra(url, metodo, corpo);
  }
});
const corpoDe = async p => {
  const x = (await p.evaluate(() => window.__POSTS)).filter(q => q.url.includes('a1_criar_comercial_avulso'));
  return x.map(q => JSON.parse(q.body));
};

(async () => {
  let todos = [];
  console.log('\n== NOVA VENDA ==');
  {
    const { b, p, erros } = await abrir('thecred/comercial/andamento', { modulos: ['COMERCIAL'] });
    checa('com a regra desligada, o botão não existe', (await p.locator('#btn-venda-avulsa').count()) === 0);
    await b.close();
    todos = todos.concat(erros);
  }
  {
    const { b, p, erros } = await abrir(
      'thecred/comercial/andamento',
      cenario(url => (url.includes('/rpc/a1_criar_comercial_avulso') ? 'co2' : undefined))
    );
    await p.click('#btn-venda-avulsa');
    checa('o botão abre a janela', await p.isVisible('#modal-venda-avulsa'));
    checa('com os empreendimentos do cliente', (await p.locator('#va-empr option').count()) > 1);
    checa('o gestor escolhe o corretor', await p.isVisible('#va-corretor'));

    await p.click('#va-salvar');
    checa('sem nome do cliente, não envia', (await corpoDe(p)).length === 0);
    await p.fill('#va-nome', 'Cliente <b>Novo</b>');
    await p.fill('#va-cpf', '111.444');
    await p.selectOption('#va-empr', 'd1');
    await p.click('#va-salvar');
    checa('CPF pela metade, não envia', (await corpoDe(p)).length === 0);

    await p.fill('#va-cpf', '111.444.777-35');
    await p.fill('#va-unidade', ' 304 ');
    await p.locator('#va-valor').pressSequentially('21200000');
    checa('o valor ganha a máscara', (await p.inputValue('#va-valor')) === '212.000,00');
    await p.click('#va-salvar');
    await p.waitForSelector('#modal-dossie:not(.hidden)', { timeout: 5000 }).catch(() => {});
    const [c] = await corpoDe(p);
    checa(
      'envia nome, CPF só com dígitos, unidade e valor em centavos',
      c &&
        c.p_titular === 'Cliente <b>Novo</b>' &&
        c.p_titular_cpf === '11144477735' &&
        c.p_empreendimento === 'd1' &&
        c.p_unidade === '304' &&
        c.p_valor_venda === 21200000,
      JSON.stringify(c)
    );
    checa('fecha a janela e abre a venda criada', await p.isVisible('#modal-dossie'));
    checa('e a janela fechou', !(await p.isVisible('#modal-venda-avulsa')));
    checa('nada executou', (await p.evaluate(() => window.__XSS)) === 0);
    const quadro = await p.textContent('#vista-andamento');
    checa('venda sem crédito mostra o valor da proposta no cartão', /212\.000,00/.test(quadro));
    await b.close();
    todos = todos.concat(erros);
  }
  {
    const { b, p, erros } = await abrir(
      'thecred/comercial/andamento',
      cenario(url =>
        url.includes('/rpc/a1_criar_comercial_avulso')
          ? { __status: 400, corpo: { message: 'esteira_sem_situacao_inicial' } }
          : undefined
      )
    );
    await p.click('#btn-venda-avulsa');
    await p.fill('#va-nome', 'Cliente');
    await p.selectOption('#va-empr', 'd1');
    await p.click('#va-salvar');
    await p.waitForTimeout(300);
    checa(
      'a recusa do banco chega em português',
      /situação inicial/.test(await p.textContent('#toast-wrap')),
      await p.textContent('#toast-wrap')
    );
    checa(
      'com a janela aberta e o botão liberado',
      (await p.isVisible('#modal-venda-avulsa')) && (await p.isEnabled('#va-salvar'))
    );
    await b.close();
    todos = todos.concat(erros.filter(e => !/400/.test(e)));
  }
  {
    const { b, p, erros } = await abrir('thecred/comercial/andamento', {
      // as permissões do parceiro são relidas do banco na abertura
      ...cenario(url =>
        /a1_partners\?/.test(url) && /id=eq\.p3/.test(url)
          ? [
              {
                id: 'p3',
                name: 'Ana Souza',
                type: 'corretor',
                is_active: true,
                permissions: { co_ver: true, co_editar: true }
              }
            ]
          : undefined
      ),
      usuario: {
        id: 'p3',
        tenant_id: 't1',
        name: 'Ana Souza',
        role: 'partner',
        partnerType: 'corretor',
        permissions: { co_ver: true, co_editar: true }
      }
    });
    if (await p.locator('#btn-venda-avulsa').count()) {
      await p.click('#btn-venda-avulsa');
      checa('corretor não escolhe corretor: cria no próprio nome', !(await p.isVisible('#va-corretor')));
    } else checa('o corretor com permissão tem o botão', false, 'botão ausente');
    await b.close();
    todos = todos.concat(erros);
  }
  process.exit(resumo(todos));
})();
