// Salvar um processo não pode apagar quem cuida dele.
//
// O QUE ACONTECIA
//   Repasse e Registro liam o quadro sem pedir empresa_id, correspondente_id e
//   analista_id. A ficha abria com esses campos vazios (no Repasse, adivinhados
//   pelo nome) e Salvar gravava o vazio por cima do vínculo que estava no banco.
//   Quem perde o analista perde o processo da lista: a visibilidade é por id.
//
// O dublê devolve SÓ as colunas pedidas, como o PostgREST. Foi devolver tudo que
// deixou esse erro passar.
const { abrir, checa, resumo } = require('./comum');
const { responder } = require('./fake');

const MAL = '<img src=x onerror="window.__XSS=1">';
const IDS = { empresa_id: 'e1', correspondente_id: 'p8', analista_id: 'p2' };

function cenario(vinculos) {
  const pedidos = [];
  const antes = (url, metodo, corpo) => {
    if (!/rest\/v1\/a1_cases/.test(url)) return undefined;
    if (metodo === 'PATCH') pedidos.push(JSON.parse(corpo));
    if (metodo !== 'GET') return undefined;
    const base = responder(url.replace(/([?&])select=[^&]*/, '$1x=1'), 'GET', null, {});
    // O nome gravado é antigo: o cadastro mudou de nome depois.
    const linhas = base.map(c =>
      c.id === 'c1'
        ? {
            ...c,
            ...vinculos,
            manager_name: 'Nome Antigo ' + MAL,
            partner_name: 'Empresa de Antes',
            payload: { ...c.payload, usuario_correspondente: 'Nome Antigo' }
          }
        : c
    );
    const sel = (/[?&]select=([^&]*)/.exec(url) || [])[1];
    if (!sel) return linhas;
    const cols = decodeURIComponent(sel).split(',');
    return linhas.map(c => Object.fromEntries(cols.filter(k => k in c).map(k => [k, c[k]])));
  };
  return { pedidos, antes };
}

(async () => {
  let todos = [];
  for (const [pagina, abrirFicha, campos] of [
    ['repasse', 'openCard', ['e-partner', 'e-usuario', 'e-manager']],
    ['registro', 'openCase', ['md-empresa', 'md-correspondente', 'md-analista']]
  ]) {
    for (const [nome, ids] of [
      ['gente do cadastro', IDS],
      [
        'gente que saiu do cadastro',
        { empresa_id: 'e-fora', correspondente_id: 'p-fora', analista_id: 'a-fora' }
      ]
    ]) {
      const { pedidos, antes } = cenario(ids);
      const { b, p, erros } = await abrir('thecred/' + pagina, { antes, semCsp: true });
      await p.evaluate(f => window[f]('c1'), abrirFicha);
      await p.waitForTimeout(600);
      const lidos = await p.evaluate(l => l.map(i => document.getElementById(i)?.value), campos);
      checa(
        `${pagina}, ${nome}: a ficha abre com os três vínculos`,
        lidos.join() === Object.values(ids).join(),
        lidos.join()
      );
      await p.evaluate(() => window.saveCase());
      await p.waitForTimeout(600);
      const g = pedidos.find(x => 'client_name' in x) || {};
      checa(
        `${pagina}, ${nome}: Salvar sem mexer mantém os três`,
        Object.entries(ids).every(([k, v]) => g[k] === v),
        JSON.stringify([g.empresa_id, g.correspondente_id, g.analista_id])
      );
      checa(
        `${pagina}, ${nome}: nenhuma carga de XSS executou`,
        (await p.evaluate(() => window.__XSS)) === 0
      );
      await b.close();
      todos = todos.concat(erros);
    }
  }
  process.exit(resumo(todos) ? 1 : 0);
})();
