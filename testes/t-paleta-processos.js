// Paleta (Ctrl+K): "Buscar tela, processo ou pessoa".
//
// O relato (THE CRED, 16/12): "essa consulta funciona? já digitei vários nomes,
// nada aparece". A paleta só procurava nome de TELA; o campo prometia processo
// e pessoa. Agora o nome ou CPF do cliente vai ao banco (Leads, Repasse e
// Registro, que moram em a1_cases) e o resultado abre o processo direto, por
// ?abrir=<id>. Parceiro não busca processo: a carteira dele é recortada na
// tela, e a paleta mostraria nomes que ele não pode ver.
const { abrir, checa, resumo } = require('./comum');

const ACHADOS = [
  {
    id: 'c2',
    module_key: 'repasse',
    client_name: 'Pedro Lima',
    client_cpf: '11144477735',
    stage_name: 'Análise'
  },
  {
    id: 'rg9',
    module_key: 'registro',
    client_name: 'João da Conceição',
    client_cpf: '123.456.789-09',
    stage_name: 'Cartório'
  },
  { id: 'ld3', module_key: 'crm', client_name: 'Joana Prado', client_cpf: '', stage_name: 'Novo' }
];

async function buscar(p, txt) {
  await p.fill('#sb-paleta-campo', txt);
  await p.dispatchEvent('#sb-paleta-campo', 'input');
  await p.waitForTimeout(700);
  return p.evaluate(() =>
    [...document.querySelectorAll('#sb-paleta-lista .sb-paleta-item')].map(a => ({
      t: a.textContent.trim(),
      h: a.getAttribute('href')
    }))
  );
}

(async () => {
  const todosErros = [];

  console.log('== GESTOR: NOME E CPF ACHAM O PROCESSO ==');
  {
    const pedidos = [];
    const { b, p, erros } = await abrir('andamento.html', {
      antes: (url, metodo) => {
        if (metodo === 'GET' && /\/a1_cases\?/.test(url) && /ilike/.test(url)) {
          pedidos.push(decodeURIComponent(url));
          return ACHADOS;
        }
        return undefined;
      }
    });
    await p.keyboard.press('Control+k');
    await p.waitForTimeout(200);
    checa('Ctrl+K abre a paleta', await p.locator('#sb-paleta-campo').isVisible());

    let r = await buscar(p, 'joao conceicao');
    const joao = r.find(x => /João da Conceição/.test(x.t));
    checa('nome sem acento acha "João da Conceição"', !!joao, JSON.stringify(r));
    checa('e mostra o módulo e a etapa', joao && /Registro/.test(joao.t) && /Cartório/.test(joao.t));
    checa(
      'o link abre o processo no Registro',
      joao && joao.h === '/thecred/registro?abrir=rg9',
      joao && joao.h
    );
    checa(
      'quem não tem as duas palavras fica de fora',
      !r.some(x => /Pedro|Joana/.test(x.t)),
      JSON.stringify(r)
    );
    const u = pedidos[pedidos.length - 1] || '';
    checa(
      'a consulta vai aos módulos licenciados (Repasse e Registro aqui), só ativos',
      /module_key=in\.\([a-z,]*repasse,registro\)/.test(u) && /archived=eq\.false/.test(u),
      u.slice(0, 200)
    );
    checa(
      'e não pede colunas além do necessário',
      /select=id,module_key,client_name,client_cpf,stage_name/.test(u)
    );

    r = await buscar(p, '123.456.789-09');
    checa(
      'CPF com pontuação acha',
      r.some(x => x.h === '/thecred/registro?abrir=rg9'),
      JSON.stringify(r)
    );
    r = await buscar(p, '12345678909');
    checa(
      'CPF só com os números acha o gravado com pontuação',
      r.some(x => x.h === '/thecred/registro?abrir=rg9')
    );
    checa(
      'a busca por CPF usa o campo do CPF',
      /client_cpf=ilike/.test(pedidos[pedidos.length - 1] || ''),
      pedidos[pedidos.length - 1]
    );

    r = await buscar(p, 'pedro');
    const pedro = r.find(x => /Pedro Lima/.test(x.t));
    checa(
      'processo do Repasse abre no Andamento',
      pedro && pedro.h === '/thecred/repasse/andamento?abrir=c2',
      JSON.stringify(r)
    );
    r = await buscar(p, 'joana');
    checa(
      'lead abre em Leads',
      r.some(x => x.h === '/thecred/crm?abrir=ld3'),
      JSON.stringify(r)
    );

    r = await buscar(p, 'repasse');
    checa(
      'nome de tela continua achando a tela',
      r.some(x => /Repasse · Andamento/.test(x.t)),
      JSON.stringify(r)
    );

    const antes = pedidos.length;
    await buscar(p, 'jo');
    checa('menos de 3 letras não vai ao banco', pedidos.length === antes);

    r = await buscar(p, 'zzzz');
    const vazio = await p.locator('#sb-paleta-lista').textContent();
    checa(
      'sem resultado, diz que não achou tela nem processo',
      r.length === 0 && /processo/.test(vazio),
      vazio
    );
    checa('nenhum XSS', (await p.evaluate(() => window.__XSS || 0)) === 0);
    checa('sem erro de JS', erros.length === 0, erros[0] || '');
    todosErros.push(...erros);
    await b.close();
  }

  console.log('\n== PARCEIRO NÃO BUSCA PROCESSO ==');
  {
    const pedidos = [];
    const corretor = {
      id: 'p3',
      tenant_id: 't1',
      name: 'Ana Souza',
      role: 'partner',
      type: 'corretor',
      permissions: { ver_repasses: true }
    };
    const { b, p, erros } = await abrir('andamento.html', {
      usuario: corretor,
      antes: (url, metodo) => {
        if (metodo === 'GET' && /\/a1_cases\?/.test(url) && /ilike/.test(url)) pedidos.push(url);
        return undefined;
      }
    });
    await p.keyboard.press('Control+k');
    await p.waitForTimeout(200);
    await buscar(p, 'pedro lima');
    checa('a paleta do parceiro não consulta processos', pedidos.length === 0, String(pedidos.length));
    checa('sem erro de JS', erros.length === 0, erros[0] || '');
    todosErros.push(...erros);
    await b.close();
  }

  console.log('\n== ?abrir= ABRE O PROCESSO ==');
  {
    // A Geral, a agenda e os avisos mandavam ?caso= e ?lead=, que tela nenhuma
    // lê: o clique abria o quadro, e a pessoa procurava o processo de novo.
    // A Pré-análise fica de fora: lá ?lead= é outra coisa (o lead de origem).
    const { lerFonte } = require('./fonte');
    const mortos = ['src/shared/ui/modulo-shell.js', 'src/pages/geral/main.js'].flatMap(f =>
      (lerFonte(f).match(/\/(andamento|repasse|listagem|registro|crm)\?(caso|lead|id)=/g) || []).map(
        x => f + x
      )
    );
    checa('nenhum link usa um parâmetro que a tela não lê', mortos.length === 0, mortos.join());
  }
  {
    const { b, p, erros } = await abrir('andamento.html?abrir=c2');
    await p.waitForTimeout(800);
    checa(
      'o Andamento abre o processo do endereço',
      await p.evaluate(() => !document.getElementById('modal-card-bg').classList.contains('hidden'))
    );
    checa('sem erro de JS', erros.length === 0, erros[0] || '');
    todosErros.push(...erros);
    await b.close();
  }

  process.exit(resumo(todosErros) ? 1 : 0);
})();
