const { chromium } = require('playwright');
const BASE = 'http://localhost:' + (process.env.PORTA_TESTE || 8099);
// A planilha de exemplo vive no repositório, com as mesmas 11 colunas da base
// real e dados inventados. Antes isto apontava para o arquivo que o cliente
// enviou uma vez, guardado fora do projeto: quando aquela pasta sumiu, o teste
// passou a falhar por falta de arquivo — e na CI nunca teria funcionado.
// Gerada por testes/fixtures/gerar-planilha.py.
const path = require('path');
const ARQ = path.join(__dirname, 'fixtures', 'base-exemplo.xlsx');

// Banco de mentira que reflete o que o cliente REALMENTE tem cadastrado hoje
const ANALISTAS = [
  'AMANDA DA SILVA RODRIGUES',
  'ANDREIA PEREIRA SOUSA SILVA',
  'GILBERTO FERREIRA',
  'JANAILSON DE OLIVEIRA ARAUJO',
  'LUIS GUILHERME OLIVEIRA SOARES',
  'TEYCIVANNE RIBEIRO DE OLIVEIRA',
  'THYAGO DE FRANÇA BARBOSA'
].map((n, i) => ({ id: 'an' + i, name: n, is_active: true }));
const REGIONAIS = [
  'AGAPE',
  'AR CONSTRUTORA',
  'AVULSO',
  'CANOPUS',
  'COESA',
  'CONSTENG',
  'CONSTRUVILLE',
  'DOMUS',
  'ESTRELA DA MANHÃ',
  'JD CONSTRUTORA',
  'LOGUS ENGENHARIA',
  'MONTANA',
  'MOREIRA E SOUSA',
  'RIVELLO',
  'TERRAS CONSTRUTORA',
  'TRIUNFO',
  'VOITTO'
];
const ETAPAS = [
  'A ENVIAR CONFORMIDADE',
  'AGUARDANDO CONFORMIDADE',
  'AGUARDANDO ENTREVISTA',
  'AGUARDANDO LAUDO',
  'AGUARDANDO ASSINATURA CEF',
  'PENDENTE',
  'INCONFORME'
].map((n, i) => ({ id: 'et' + i, name: n, position: i + 1, is_initial: i === 0 }));
const MUNI = {
  TERESINA: [{ nome: 'Teresina', uf: 'PI' }],
  TIMON: [{ nome: 'Timon', uf: 'MA' }],
  ALTOS: [{ nome: 'Altos', uf: 'PI' }],
  DEMERVAL: [{ nome: 'Demerval Lobão', uf: 'PI' }]
};

const criados = [];
// O que "o banco" já tem de processo. O dublê antigo respondia sempre [], e com
// isso importar duas vezes nunca parecia repetir ninguém.
let processos = [];
let leituraFalha = false;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  const erros = [];
  p.on('pageerror', e => erros.push('JS: ' + e.message));
  p.on('console', m => {
    const t = m.text();
    if (m.type() === 'error' && !/ERR_|fonts|favicon/.test(t)) erros.push('console: ' + t);
  });
  await p.addInitScript(() => {
    localStorage.setItem('a1_token', 'tok');
    localStorage.setItem('a1_slug', 'thecred');
    localStorage.setItem(
      'a1_user',
      JSON.stringify({ id: 'u1', tenant_id: 't1', name: 'Julio', role: 'owner' })
    );
  });
  await p.route(/supabase\.co/, async r => {
    const u = r.request().url(),
      m = r.request().method();
    const j = x => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (m !== 'GET') {
      const corpo = JSON.parse(r.request().postData() || '{}');
      const tabela = u.split('/rest/v1/')[1].split('?')[0];
      criados.push({ url: tabela, m, corpo });
      if (tabela === 'a1_cases' && m === 'POST')
        processos.push({ archived: false, ...corpo, id: 'c' + criados.length });
      return j([{ ...corpo, id: 'novo-' + criados.length }]);
    }
    if (u.includes('/rpc/')) return j(true);
    if (u.includes('type=eq.analista')) return j(ANALISTAS);
    if (u.includes('type=eq.corretor')) return j([]);
    if (u.includes('type=eq.coordenador')) return j([]);
    if (u.includes('type=eq.modalidade')) return j([]);
    if (u.includes('type=eq.agencia')) return j([]);
    if (u.includes('a1_stages')) return j(ETAPAS);
    if (u.includes('a1_config')) return j([{ value: JSON.stringify(REGIONAIS) }]);
    if (u.includes('a1_municipios')) {
      const nome = decodeURIComponent((u.match(/nome=ilike\.([^&*]+)/) || [])[1] || '').toUpperCase();
      return j(MUNI[nome] || []);
    }
    if (u.includes('a1_partners')) return j([]);
    if (u.includes('a1_cases')) {
      if (leituraFalha) return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      if (!u.includes('module_key=eq.repasse') || u.includes('archived=eq')) return j([]);
      return j(processos);
    }
    return j([]);
  });

  await p.goto(BASE + '/importar.html', { waitUntil: 'load' });
  await p.waitForTimeout(1200);

  console.log('== 1. LER A PLANILHA ==');
  await p.setInputFiles('#arq', ARQ);
  await p.waitForTimeout(2500);
  const info = await p.locator('#arq-info').textContent();
  console.log('  ' + info.trim());

  console.log('\n== 2. RECONHECIMENTO DAS COLUNAS ==');
  const mapa = await p.evaluate(() => {
    const o = {};
    document.querySelectorAll('#mapa select').forEach(s => {
      const rot = s.closest('.campo').querySelector('label').textContent;
      o[rot] = s.value
        ? s.value + ' · ' + (s.options[s.selectedIndex].textContent.split('·')[1] || '').trim()
        : '(não achou)';
    });
    return o;
  });
  Object.entries(mapa).forEach(([k, v]) => console.log(`  ${k.padEnd(26)} ← ${v}`));
  console.log('  obs: ' + (await p.locator('#mapa-obs').textContent()).trim());

  console.log('\n== 3. CONFERÊNCIA ==');
  await p.click('button:has-text("Conferir a base")');
  await p.waitForTimeout(3000);
  const resumo = await p.locator('#conf-resumo').textContent();
  console.log('  ' + resumo.replace(/\s+/g, ' ').trim().slice(0, 900));

  const secoes = await p.evaluate(() => {
    const out = [];
    document.querySelectorAll('#conf-corpo > div').forEach(d => {
      const tit = d.querySelector('div').textContent;
      const linhas = [...d.querySelectorAll('tbody tr')].map(tr => {
        const td = tr.querySelectorAll('td');
        return `${td[0]?.textContent.trim()} → ${td[1]?.textContent.trim()}${td[2]?.textContent.trim() ? ' (' + td[2].textContent.trim() + ')' : ''}`;
      });
      out.push({ tit, linhas });
    });
    return out;
  });
  for (const s of secoes) {
    console.log(`\n  --- ${s.tit} (${s.linhas.length})`);
    s.linhas.slice(0, 8).forEach(l => console.log('      ' + l));
    if (s.linhas.length > 8) console.log(`      … mais ${s.linhas.length - 8}`);
  }

  console.log('\n== 4. SITUAÇÃO → ETAPA ==');
  const et = await p.evaluate(() =>
    [...document.querySelectorAll('#tb-etapas tr')].map(tr => {
      const td = tr.querySelectorAll('td');
      return `${td[0].textContent.trim()} (${td[1].textContent.trim()}) → ${td[2].querySelector('select').selectedOptions[0].textContent.trim()}`;
    })
  );
  et.forEach(x => console.log('  ' + x));

  console.log('\n== 5. RESUMO ==');
  console.log('  ' + (await p.locator('#imp-resumo').textContent()).trim());
  await p.screenshot({ path: __dirname + '/import-conf.png', fullPage: true });

  console.log('\n== 6. IMPORTANDO DE VERDADE ==');
  await p.click('#btn-importar');
  await p.waitForFunction(() => /Concluído|Parou/.test(document.getElementById('imp-passo').textContent), {
    timeout: 120000
  });
  await p.waitForTimeout(800);
  console.log('  ' + (await p.locator('#imp-antes').textContent()).replace(/\s+/g, ' ').trim());

  const porTabela = {};
  criados.forEach(c => {
    porTabela[c.url] = (porTabela[c.url] || 0) + 1;
  });
  console.log('\n  gravações por tabela:', JSON.stringify(porTabela));
  const cadastros = criados.filter(c => c.url === 'a1_partners' && c.m === 'POST');
  const porTipo = {};
  cadastros.forEach(c => {
    porTipo[c.corpo.type] = (porTipo[c.corpo.type] || 0) + 1;
  });
  console.log('  cadastros criados:', JSON.stringify(porTipo));
  const proc = criados.filter(c => c.url === 'a1_cases');
  console.log('  processos criados:', proc.length);

  console.log('\n  --- exemplo de processo criado ---');
  console.log('  ' + JSON.stringify(proc[0].corpo, null, 1).replace(/\n/g, '\n  '));

  console.log('\n  --- conferências ---');
  // As contagens vêm da planilha de exemplo do repositório (5 linhas), e não de
  // um arquivo de fora que pode desaparecer. Onde dá, a conferência é sobre o
  // CONTEÚDO, que não apodrece quando a planilha ganhar mais uma linha.
  let bad = 0;
  const ok = (n, c, x = '') => {
    if (!c) bad++;
    console.log(`  ${c ? '✓' : '✗'} ${n}${c ? '' : '  ' + x}`);
  };
  ok('5 processos, um por linha', proc.length === 5, 'n=' + proc.length);
  ok(
    'todo processo tem etapa',
    proc.every(c => c.corpo.stage_id && c.corpo.stage_name)
  );
  ok(
    'todo processo tem cliente',
    proc.every(c => c.corpo.client_name)
  );
  ok(
    'CPF só com dígitos',
    proc.every(c => /^\d*$/.test(c.corpo.client_cpf))
  );
  ok(
    'CPF com 11 dígitos',
    proc.every(c => c.corpo.client_cpf.length === 11)
  );
  ok(
    'data no formato ISO ou vazia',
    proc.every(c => !c.corpo.payload.data_venda || /^\d{4}-\d{2}-\d{2}$/.test(c.corpo.payload.data_venda))
  );
  const semData = proc.filter(c => !c.corpo.payload.data_venda).length;
  ok('linha sem data da venda não trava a importação', semData === 1, 'semData=' + semData);
  const teresina = proc.filter(c => c.corpo.payload.cidade === 'Teresina');
  ok('Teresina veio com PI', teresina.length > 0 && teresina.every(c => c.corpo.payload.estado === 'PI'));
  const timon = proc.filter(c => c.corpo.payload.cidade === 'Timon');
  ok('Timon veio com MA (nao PI)', timon.length > 0 && timon.every(c => c.corpo.payload.estado === 'MA'));
  ok(
    'analista ligado pelo nome completo',
    proc.some(c => c.corpo.manager_name === 'AMANDA DA SILVA RODRIGUES'),
    proc.map(c => c.corpo.manager_name).join('|')
  );
  const semAnalista = proc.filter(c => !c.corpo.manager_name);
  ok(
    'analista que não existe no cadastro fica em branco, não inventa',
    semAnalista.length === 1,
    'semAnalista=' + semAnalista.length
  );
  const comRegional = proc.filter(c => c.corpo.payload.regional);
  ok('construtora conhecida vira regional', comRegional.length === 4, 'n=' + comRegional.length);
  const comAgencia = proc.filter(c => c.corpo.payload.agencia);
  ok(
    'agência com número e nome',
    comAgencia.length === 4 && comAgencia.every(c => /^\d+ - /.test(c.corpo.payload.agencia)),
    comAgencia.map(c => c.corpo.payload.agencia).join('|')
  );
  ok(
    'modalidade preenchida',
    proc.every(c => c.corpo.payload.modalidade)
  );
  ok(
    'marcado como vindo de importação',
    proc.every(c => c.corpo.payload.origem === 'importacao')
  );
  ok('3 corretores, sem repetir', porTipo.corretor === 3, 'n=' + porTipo.corretor);
  ok('2 coordenadores', porTipo.coordenador === 2, 'n=' + porTipo.coordenador);
  ok('3 modalidades', porTipo.modalidade === 3, 'n=' + porTipo.modalidade);
  ok('2 agências', porTipo.agencia === 2, 'n=' + porTipo.agencia);
  const ligacoes = criados.filter(c => c.url === 'a1_partners' && c.m === 'PATCH');
  ok('corretores ligados ao coordenador', ligacoes.length > 0);
  const desconhecida = proc.find(c => c.corpo.client_name === 'CLIENTE EXEMPLO CINCO');
  ok(
    'status que não existe cai na etapa inicial, e não fora do pipeline',
    !!desconhecida && !!desconhecida.corpo.stage_id,
    JSON.stringify(desconhecida && desconhecida.corpo.stage_name)
  );

  // ── A MESMA PLANILHA DE NOVO ──────────────────────────────────────────────
  // Antes criava os cinco outra vez: cliente repetido no quadro de quem usa.
  const casosCriados = () => criados.filter(c => c.url === 'a1_cases' && c.m === 'POST');
  const texto = sel => p.locator(sel).evaluate(e => e.textContent.replace(/\s+/g, ' ').trim());
  const conferirArquivo = async arq => {
    await p.setInputFiles('#arq', arq);
    await p.waitForFunction(() =>
      /linha\(s\) de dados|Não consegui/.test(document.getElementById('arq-info').textContent)
    );
    await p.click('button:has-text("Conferir a base")');
    await p.waitForFunction(() => !document.querySelector('#conf-corpo .spinner'));
  };
  const importarTudo = async () => {
    await p.click('#btn-importar');
    await p.waitForFunction(() => /Concluído|Parou/.test(document.getElementById('imp-passo').textContent));
  };
  const csv = (...linhas) => ({
    name: 'base.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(['CLIENTE;CPF;NOME DO EMPREENDIMENTO;UNIDADE;STATUS', ...linhas].join('\n'))
  });
  console.log('\n== 7. A MESMA PLANILHA DE NOVO ==');
  await conferirArquivo(ARQ);
  const r2 = await texto('#imp-resumo');
  ok(
    'a prévia diz 0 novos e 5 que já existem',
    /criar 0 processo/.test(r2) && /5 linha\(s\) já existem/.test(r2),
    r2
  );
  const lista2 = await texto('#imp-repetidos');
  ok(
    'a prévia lista quem já existe, com a linha',
    /2 ?CLIENTE EXEMPLO UM/.test(lista2) && /CLIENTE EXEMPLO CINCO/.test(lista2),
    lista2
  );
  let antes = casosCriados().length;
  await importarTudo();
  ok(
    'nenhum processo criado de novo',
    casosCriados().length === antes,
    'criou ' + (casosCriados().length - antes)
  );
  ok(
    'e nada foi atualizado nem apagado',
    !criados.some(c => c.url === 'a1_cases' && c.m !== 'POST'),
    criados.map(c => c.m + ' ' + c.url).join(',')
  );
  const fim = await texto('#imp-fim');
  ok('o fim diz quantos já existiam', /0 processo\(s\) novo/.test(fim) && /5 já existia/.test(fim), fim);

  console.log('\n== 8. O QUE É NOVO E O QUE É REPETIDO ==');
  const HOSTIL = '<img src=x onerror="window.__XSS=1">';
  await p.evaluate(() => (window.__XSS = 0));
  processos = [
    {
      id: 'a',
      client_name: 'Maria Antiga',
      client_cpf: '444.555.666-80',
      development: 'Jardim Ipê',
      unit: '101',
      archived: false
    },
    {
      id: 'b',
      client_name: 'Arquivada',
      client_cpf: '01234567890',
      development: '',
      unit: null,
      archived: true
    },
    {
      id: 'd',
      client_name: 'José Sem Cpf',
      client_cpf: '',
      development: 'Jardim Ipê',
      unit: '7',
      archived: false
    },
    {
      id: 'e',
      client_name: 'Meio a Meio',
      client_cpf: '77788899941',
      development: 'Jardim Ipê',
      unit: '',
      archived: false
    }
  ];
  await conferirArquivo(
    csv(
      'MARIA ANTIGA;44455566680;JARDIM IPE;101;PENDENTE',
      'MARIA ANTIGA;444.555.666-80;Jardim Ipê;102;PENDENTE',
      'ARQUIVADA;1234567890;JARDIM IPE;5;PENDENTE',
      'ARQUIVADA;1234567890;JARDIM IPE;6;PENDENTE',
      'JOSE SEM CPF;;Jardim Ipe;7;PENDENTE',
      'JOSE SEM CPF;;Jardim Ipe;8;PENDENTE',
      'NOVA PESSOA;55566677755;Jardim Ipe;9;PENDENTE',
      'NOVA PESSOA;555.666.777-55;JARDIM IPÊ;9;PENDENTE',
      `${HOSTIL.replace(/"/g, "'")};44455566680;JARDIM IPE;101;PENDENTE`,
      'MARIA ANTIGA;44455566680;JARDIM IPE;;PENDENTE',
      'MEIO A MEIO;77788899941;;33;PENDENTE'
    )
  );
  const mapa8 = await p.evaluate(() => window.G.mapa);
  ok(
    '"NOME DO EMPREENDIMENTO" não vira cliente',
    mapa8.cliente === 'A' && mapa8.empreendimento === 'C',
    JSON.stringify(mapa8)
  );
  const l8 = await p
    .locator('#imp-repetidos tbody tr')
    .evaluateAll(t => t.map(x => x.textContent.replace(/\s+/g, ' ')));
  ok(
    'reconhece por CPF, empreendimento e unidade',
    l8.some(x => /MARIA ANTIGA.*101.*já existe no Repasse/.test(x)),
    l8.join('/')
  );
  // Com o CPF igual e o processo sem empreendimento nem unidade, não dá para
  // saber se é a mesma compra: as duas linhas entram, e a prévia avisa.
  const av8 = await p
    .locator('#imp-avisos tbody tr')
    .evaluateAll(t => t.map(x => x.textContent.replace(/\s+/g, ' ')));
  ok(
    'a linha em dúvida vai para o aviso, com o que falta e onde',
    av8.length === 4 &&
      /^ ?4 ?ARQUIVADA.*5.*CPF já tem processo arquivado \(sem empreendimento e unidade\): falta empreendimento e unidade no processo/.test(
        av8[0]
      ) &&
      /^ ?5 ?ARQUIVADA.*6/.test(av8[1]),
    av8.join('/')
  );
  ok(
    'falta na planilha também avisa, e mostra qual é o processo',
    /MARIA ANTIGA.*CPF já tem processo \(Jardim Ipê · 101\): falta unidade na planilha/.test(av8[2]),
    av8[2]
  );
  ok(
    'os dois lados pela metade: diz o que falta em cada um',
    /MEIO A MEIO.*falta empreendimento na planilha; falta unidade no processo/.test(av8[3]),
    av8[3]
  );
  ok('e a lista de puladas não tem nenhuma delas', !l8.some(x => /ARQUIVADA|MEIO/.test(x)), l8.join('/'));
  const resumo8 = () => texto('#imp-resumo');
  const conta8 = async () => Number((await resumo8()).match(/criar (\d+) processo/)[1]);
  ok('a conta de novos inclui as linhas com aviso', (await conta8()) === 7, await resumo8());
  await p.uncheck('#imp-com-aviso');
  ok(
    'desmarcando, elas saem da conta e o aviso diz isso',
    (await conta8()) === 3 && /vão ficar de fora/.test(await texto('#imp-avisos')),
    await resumo8()
  );
  await p.check('#imp-com-aviso');
  ok(
    'sem CPF, reconhece por nome e unidade',
    l8.some(x => /JOSE SEM CPF.*7.*já existe/.test(x)),
    l8.join('/')
  );
  ok(
    'aponta a repetição dentro da planilha',
    l8.some(x => /^ ?9.*NOVA PESSOA.*repete a linha 8/.test(x)),
    l8.join('/')
  );
  antes = casosCriados().length;
  await importarTudo();
  const novos = casosCriados()
    .slice(antes)
    .map(c => `${c.corpo.client_name} ${c.corpo.unit}`);
  ok(
    'outra unidade do mesmo cliente entra; repetido não',
    JSON.stringify(novos) ===
      JSON.stringify([
        'MARIA ANTIGA 102',
        'ARQUIVADA 5',
        'ARQUIVADA 6',
        'JOSE SEM CPF 8',
        'NOVA PESSOA 9',
        'MARIA ANTIGA null',
        'MEIO A MEIO 33'
      ]),
    novos.join(' | ')
  );
  const fim8 = await texto('#imp-fim');
  ok(
    'o fim repete a lista do que entrou com aviso',
    /7 processo\(s\) novo/.test(fim8) && /Entraram com aviso, confira se não repetem \(4\)/.test(fim8),
    fim8
  );
  ok(
    'e o registro marca a linha',
    /ARQUIVADA → PENDENTE\. Confira: CPF já tem processo/.test(await texto('#reg'))
  );
  ok(
    'empreendimento da planilha vai para o processo',
    casosCriados().find(c => c.corpo.client_name === 'NOVA PESSOA').corpo.development === 'Jardim Ipe'
  );

  console.log('\n== 8b. DEIXAR AS LINHAS COM AVISO DE FORA ==');
  processos = [
    { id: 'f', client_name: 'Dúvida', client_cpf: '77788899941', development: '', archived: false }
  ];
  await conferirArquivo(
    csv('DUVIDA;77788899941;Jardim Ipe;1;PENDENTE', 'CERTA;55566677755;Jardim Ipe;2;PENDENTE')
  );
  ok('planilha nova volta com a opção marcada', await p.isChecked('#imp-com-aviso'));
  await p.uncheck('#imp-com-aviso');
  antes = casosCriados().length;
  await importarTudo();
  const so = casosCriados()
    .slice(antes)
    .map(c => c.corpo.client_name);
  ok('só entra a que não tem dúvida', so.join() === 'CERTA', so.join());
  ok(
    'e o fim diz que a outra ficou de fora por escolha',
    /Ficaram de fora por escolha \(1\)/.test(await texto('#imp-fim')) &&
      /DUVIDA, deixada de fora/.test(await texto('#reg'))
  );

  console.log('\n== 9. SEM CONSEGUIR LER O QUE EXISTE, NÃO IMPORTA ==');
  await conferirArquivo(csv('OUTRA;66677788830;Jardim Ipe;1;PENDENTE'));
  leituraFalha = true;
  antes = criados.length;
  await importarTudo();
  ok(
    'leitura recusada para antes de gravar',
    criados.length === antes && /Parou/.test(await texto('#imp-passo'))
  );
  ok('e a pessoa pode tentar de novo', await p.locator('#btn-importar').isEnabled());
  await p.click('button:has-text("Conferir a base")');
  await p.waitForFunction(() =>
    /Não consegui ler os processos/.test(document.getElementById('imp-resumo').textContent)
  );
  ok('na conferência, o botão fica travado', await p.locator('#btn-importar').isDisabled());
  ok('nada da planilha virou código (XSS)', (await p.evaluate(() => window.__XSS)) === 0);
  erros.splice(0, erros.length, ...erros.filter(e => !/500/.test(e))); // o 500 foi provocado acima

  const porEtapa = {};
  proc.forEach(c => {
    porEtapa[c.corpo.stage_name] = (porEtapa[c.corpo.stage_name] || 0) + 1;
  });
  console.log('\n  --- distribuição no pipeline ---');
  Object.entries(porEtapa)
    .sort((a, b) => b[1] - a[1])
    .forEach(([k, v]) => console.log(`  ${String(v).padStart(3)}  ${k}`));

  console.log(erros.length ? '\nERROS:\n' + erros.slice(0, 8).join('\n') : '\nsem erros de JS');
  await b.close();
  process.exit(erros.length || bad ? 1 : 0); // a CI lê o código de saída
})();
