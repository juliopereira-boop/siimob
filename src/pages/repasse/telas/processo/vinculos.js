// ─── Repasse › Processo › Vínculos ───────────────────────────────────────
// Coordenador, corretor e imobiliária andam juntos nos formulários.
import { acoes } from '../../../../shared/ui/acoes.js';
import { selOpts } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  aoTrocarCoordenador: el => aoTrocarCoordenador(el.dataset.pre),
  aoTrocarCorretor: el => aoTrocarCorretor(el.dataset.pre),
  aoTrocarImobiliaria: el => aoTrocarImobiliaria(el.dataset.pre)
});

// ─── Coordenador e corretor andam juntos nos formulários ─────────────────────
// O vínculo mora no cadastro do corretor (extra.coordenador_id) — continua
// sendo a única verdade. Aqui os dois campos só se ajudam: escolher o corretor
// mostra o coordenador dele; escolher o coordenador encurta a lista de
// corretores para a equipe dele. Nada de coordenador é gravado no processo,
// senão trocar o corretor de equipe deixaria os processos antigos mentindo.

// A imobiliária do corretor mora em extra.imobiliaria_id — o mesmo lugar em que
// o pré-cadastro por link sempre a gravou, e que o cadastro de corretor em
// Configurações agora deixa editar.
function _imobIdPorNome(nome) {
  if (!nome) return '';
  const i = (Array.isArray(G.imobs) ? G.imobs : []).find(x => x.name === nome);
  return i ? i.id : '';
}

// Corretor SEM imobiliária no cadastro aparece em qualquer imobiliária, de
// propósito: hoje quase nenhum tem o vínculo preenchido, e um filtro estrito
// esvaziaria o seletor no primeiro dia — o gestor concluiria que o sistema
// quebrou. Quem TEM vínculo só aparece na imobiliária dele, que é o que o
// filtro veio fazer. À medida que os cadastros forem preenchidos, o filtro
// aperta sozinho.
function _corretoresDaImobiliaria(nomeImob) {
  const id = _imobIdPorNome(nomeImob);
  if (!id) return null;
  return new Set(
    (Array.isArray(G.corretores) ? G.corretores : [])
      .filter(c => {
        const v = c.extra && c.extra.imobiliaria_id;
        return !v || v === id;
      })
      .map(c => c.name)
  );
}

function _imobiliariaDoCorretor(nomeCorretor) {
  if (!nomeCorretor) return '';
  const co = (Array.isArray(G.corretores) ? G.corretores : []).find(x => x.name === nomeCorretor);
  const id = co && co.extra && co.extra.imobiliaria_id;
  if (!id) return '';
  const i = (Array.isArray(G.imobs) ? G.imobs : []).find(x => x.id === id);
  return i ? i.name : '';
}

export function _corretoresParaFormulario(nomeCoord, nomeImob) {
  let todos = _corretorNames();
  if (nomeImob) {
    const daImob = _corretoresDaImobiliaria(nomeImob);
    if (daImob) todos = todos.filter(n => daImob.has(n));
  }
  if (!nomeCoord) return todos;
  const equipe = _corretoresDoCoordenador(nomeCoord);
  return equipe ? todos.filter(n => equipe.has(n)) : todos;
}

// Trocar a imobiliária refaz a lista de corretores. O que já estava escolhido
// só é mantido se continuar valendo para a nova imobiliária — senão o formulário
// gravaria um corretor de outra imobiliária sem ninguém perceber.
function aoTrocarImobiliaria(pre) {
  const bro = document.getElementById(pre + '-broker');
  const imb = document.getElementById(pre + '-re');
  if (!bro || !imb) return;
  const coo = document.getElementById(pre + '-coordenador');
  const atual = bro.value;
  const lista = _corretoresParaFormulario(coo ? coo.value : '', imb.value);
  bro.innerHTML = selOpts(lista, lista.includes(atual) ? atual : '');
  avisoCoordenador(pre);
}

function aoTrocarCorretor(pre) {
  const bro = document.getElementById(pre + '-broker');
  const coo = document.getElementById(pre + '-coordenador');
  if (!bro || !coo) return;
  const k = _coordenadorDoCorretor(bro.value);
  if (k) {
    // O coordenador pode não estar na lista se ficou inativo; acrescenta para
    // não sumir da tela o vínculo que existe de verdade.
    if (![...coo.options].some(o => o.value === k)) coo.add(new Option(k, k));
    coo.value = k;
  } else if (bro.value && coo.value && !_corretoresParaFormulario(coo.value).includes(bro.value)) {
    coo.value = '';
  }
  // O corretor também sabe de que imobiliária é. Preencher sozinho evita o par
  // errado — corretor de uma imobiliária gravado com o nome de outra.
  const imb = document.getElementById(pre + '-re');
  const nomeImob = _imobiliariaDoCorretor(bro.value);
  if (imb && nomeImob) {
    if (![...imb.options].some(o => o.value === nomeImob)) imb.add(new Option(nomeImob, nomeImob));
    imb.value = nomeImob;
  }
  avisoCoordenador(pre);
}

function aoTrocarCoordenador(pre) {
  const bro = document.getElementById(pre + '-broker');
  const coo = document.getElementById(pre + '-coordenador');
  if (!bro || !coo) return;
  const atual = bro.value;
  const imb = document.getElementById(pre + '-re');
  const lista = _corretoresParaFormulario(coo.value, imb ? imb.value : '');
  bro.innerHTML = selOpts(lista, lista.includes(atual) ? atual : '');
  avisoCoordenador(pre);
}

// Corretor sem coordenador no cadastro é situação real (veio de importação, ou
// ninguém definiu ainda). Melhor dizer do que deixar o campo vazio sem motivo.
export function avisoCoordenador(pre) {
  const el = document.getElementById(pre + '-coord-obs');
  if (!el) return;
  const bro = document.getElementById(pre + '-broker');
  const coo = document.getElementById(pre + '-coordenador');
  const semVinculo = bro && bro.value && !_coordenadorDoCorretor(bro.value);
  el.textContent = semVinculo
    ? 'Este corretor ainda não tem coordenador no cadastro. Defina em Configurações → Corretores.'
    : coo && coo.value
      ? ''
      : '';
  el.style.display = semVinculo ? '' : 'none';
}
function _empresaNames() {
  return (Array.isArray(G.empresas) ? G.empresas : []).filter(e => e.is_active !== false).map(e => e.name);
}
export function _imobNames() {
  return (Array.isArray(G.imobs) ? G.imobs : []).map(i => i.name);
}
function _ccaNames() {
  return (Array.isArray(G.partners) ? G.partners : []).map(p => p.name);
}
function _analistaNames() {
  return (Array.isArray(G.analistas) ? G.analistas : []).filter(a => a.is_active !== false).map(a => a.name);
}
// Corretores cadastrados em Configurações > Corretores. selOpts preserva o nome
// que já estiver gravado no processo mesmo que não esteja na lista (marcando
// "não cadastrado"), para não apagar o corretor de processos antigos nem o nome
// que veio da importação de PDF.
export function _corretorNames() {
  return (Array.isArray(G.corretores) ? G.corretores : [])
    .filter(c => c.is_active !== false)
    .map(c => c.name);
}
export function _convenioNames() {
  return (Array.isArray(G.convenios) ? G.convenios : []).filter(c => c.is_active !== false).map(c => c.name);
}
// A agência aparece como "número - nome", que é como ela foi cadastrada em
// Configurações. O número sozinho não diz nada; o nome sozinho repete.
// Nome do coordenador a que o corretor do processo responde. Vem do cadastro do
// corretor, não do processo — então acompanha a mudança de equipe sozinho.
export function _coordenadorDoCorretor(nomeCorretor) {
  if (!nomeCorretor) return '';
  const co = (Array.isArray(G.corretores) ? G.corretores : []).find(x => x.name === nomeCorretor);
  const id = co && co.extra && co.extra.coordenador_id;
  if (!id) return '';
  const k = (Array.isArray(G.coordenadores) ? G.coordenadores : []).find(x => x.id === id);
  return k ? k.name : '';
}

// A REGRA DOS FILTROS, valendo para todos: a lista é o cadastro somado ao que
// já está em uso nos processos. Só o cadastro esconderia dado antigo cujo
// cadastro foi apagado; só os processos esconderia cadastro novo que ainda não
// foi usado — foi exatamente o que aconteceu com a imobiliária recém-criada.
export function _opcoesFiltro(doCadastro, dosProcessos) {
  return [...new Set([...(doCadastro || []), ...(dosProcessos || [])].filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b), 'pt-BR')
  );
}
export const _ativos = lista =>
  (Array.isArray(lista) ? lista : []).filter(x => x.is_active !== false).map(x => x.name);

export function _modalidadeNames() {
  return (Array.isArray(G.modalidades) ? G.modalidades : [])
    .filter(m => m.is_active !== false)
    .map(m => m.name);
}

export function _coordenadorNames() {
  return (Array.isArray(G.coordenadores) ? G.coordenadores : [])
    .filter(k => k.is_active !== false)
    .map(k => k.name);
}

// O processo não guarda coordenador: quem tem coordenador é o CORRETOR
// (extra.coordenador_id, definido no cadastro). Filtrar por coordenador é,
// portanto, mostrar o que a equipe dele trouxe. Guardar uma cópia no processo
// deixaria os dois desencontrados no dia em que o corretor mudasse de equipe.
export function _corretoresDoCoordenador(nomeCoord) {
  const k = (Array.isArray(G.coordenadores) ? G.coordenadores : []).find(x => x.name === nomeCoord);
  if (!k) return null;
  return new Set(
    (Array.isArray(G.corretores) ? G.corretores : [])
      .filter(c => c.extra && c.extra.coordenador_id === k.id)
      .map(c => c.name)
  );
}

export function _agenciaNames() {
  return (Array.isArray(G.agencias) ? G.agencias : [])
    .filter(a => a.is_active !== false)
    .map(a => {
      const num = (a.extra && a.extra.numero) || '';
      return num ? `${num} - ${a.name}` : a.name;
    });
}

// Vínculo é gravado por id, sempre. Se algum seletor ainda entregar o NOME —
// foi o que derrubou a criação em 02/10 —, resolve pelo cadastro. Se não achar,
// vai vazio: um texto num campo uuid faz o banco recusar o processo INTEIRO, e
// perder o cliente digitado é pior que ficar sem a analista, que se corrige
// depois no cartão.
export function idDoVinculo(valor, lista) {
  const v = String(valor || '').trim();
  if (!v) return '';
  const l = Array.isArray(lista) ? lista : [];
  if (l.some(x => x && x.id === v)) return v;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return v;
  const porNome = l.find(
    x =>
      x &&
      String(x.name || '')
        .trim()
        .toLowerCase() === v.toLowerCase()
  );
  return porNome ? porNome.id : '';
}
