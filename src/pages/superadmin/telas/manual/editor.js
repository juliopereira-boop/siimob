// @ts-check
// ─── /superadmin/manual/artigo/<id>: escrever um artigo ──────────────────────
//
// Texto de um lado, como fica do outro, ao mesmo tempo. Imagem entra pelo botão,
// colada (print da tela com Ctrl+V) ou arrastada para dentro do texto.
import { enviarImagem } from '../../../../modules/site/enviar-imagem.js';
import { markdown, slugDe } from '../../../../modules/site/markdown.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { toast } from '../../base.js';
import { SA_KEY, SA_URL } from '../../estado.js';
import { M, criar, lerArtigoInteiro, mudar, voltarAoSistema } from './dados.js';
import { corpo, irPara, pintar } from './index.js';

const T = 'a1_manual_artigos';
/** @type {import('./dados.js').Artigo|null} */ let artigo = null;
let sujo = false;
let enderecoDaPessoa = false;

acoes({
  mnaVoltar: () => irPara(''),
  mnaMudou: () => mudou(),
  mnaTitulo: () => {
    if (!enderecoDaPessoa) campo('mna-slug').value = slugDe(campo('mna-titulo').value);
    mudou();
  },
  mnaSlug: el => {
    enderecoDaPessoa = true;
    const i = /** @type {HTMLInputElement} */ (el);
    i.value = slugDe(i.value);
    mudou();
  },
  mnaFerramenta: el => ferramenta(el.dataset.f || ''),
  mnaImagem: el => {
    const i = /** @type {HTMLInputElement} */ (el);
    receber(i.files).finally(() => (i.value = ''));
  },
  mnaColar: (el, ev) => {
    const arqs = /** @type {ClipboardEvent} */ (ev).clipboardData?.files;
    if (!arqs?.length) return;
    ev.preventDefault();
    receber(arqs);
  },
  mnaSoltar: (el, ev) => {
    const arqs = /** @type {DragEvent} */ (ev).dataTransfer?.files;
    if (!arqs?.length) return;
    ev.preventDefault();
    receber(arqs);
  },
  mnaSalvar: el => salvar(el.dataset.publicar === 'true'),
  mnaRestaurar: () => restaurar()
});

window.addEventListener('beforeunload', ev => {
  if (sujo) ev.preventDefault();
});

const campo = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));

/** Sair com texto não salvo pergunta antes. */
export function podeSair() {
  if (
    sujo &&
    document.getElementById('mna-conteudo') &&
    !confirm('Sair sem salvar? O que você escreveu se perde.')
  )
    return false;
  sujo = false;
  return true;
}

function mudou() {
  sujo = true;
  previa();
}
function previa() {
  const t = campo('mna-conteudo').value;
  const alvo = /** @type {HTMLElement} */ (document.getElementById('mna-previa'));
  alvo.innerHTML = t.trim()
    ? markdown(t, { manual: true })
    : '<p class="st-dica">O artigo aparece aqui enquanto você escreve.</p>';
  const a = M.assuntos.find(c => c.id === campo('mna-assunto').value);
  /** @type {HTMLElement} */ (document.getElementById('mna-endereco')).textContent =
    `siimob.com/manual/${a ? a.slug : '…'}/${campo('mna-slug').value || '…'}`;
  /** @type {HTMLElement} */ (document.getElementById('mna-grupos')).innerHTML = [
    ...new Set(M.artigos.filter(x => a && x.categoria_id === a.id && x.grupo).map(x => x.grupo || ''))
  ]
    .map(g => `<option value="${esc(g)}">`)
    .join('');
}

const FERRAMENTAS = [
  ['secao', 'Título', 'Título de seção (entra no índice do artigo)'],
  ['negrito', 'Negrito', 'Nome de botão, campo ou aba'],
  ['passos', 'Passos', 'Lista numerada'],
  ['lista', 'Lista', 'Lista com marcador'],
  ['link', 'Link', 'Link para outro artigo ou site'],
  ['dica', 'Dica', 'Aviso amarelo'],
  ['atencao', 'Atenção', 'Aviso vermelho'],
  ['quem', 'Quem pode', 'Aviso verde com a permissão']
];

function ferramenta(/** @type {string} */ f) {
  const ta = /** @type {HTMLTextAreaElement} */ (/** @type {unknown} */ (campo('mna-conteudo')));
  const { selectionStart: i, selectionEnd: j, value } = ta;
  const sel = value.slice(i, j);
  const bloco = (/** @type {string} */ antes, /** @type {string} */ padrao) =>
    `${i > 0 && !value.slice(0, i).endsWith('\n\n') ? (value[i - 1] === '\n' ? '\n' : '\n\n') : ''}${antes}${sel || padrao}`;
  /** @type {Record<string, string>} */
  const m = {
    secao: bloco('## ', 'Título da seção'),
    negrito: `**${sel || 'nome do botão'}**`,
    passos: bloco('1. ', 'Primeiro passo\n2. Segundo passo'),
    lista: bloco('- ', 'Item'),
    link: `[${sel || 'texto do link'}](/manual/)`,
    dica: bloco('> **Dica:** ', 'escreva a dica'),
    atencao: bloco('> **Atenção:** ', 'escreva o cuidado'),
    quem: bloco('> **Quem pode:** ', 'gestor e quem tiver a permissão')
  };
  if (m[f]) escrever(m[f], i, j);
}

function escrever(/** @type {string} */ txt, /** @type {number=} */ i, /** @type {number=} */ j) {
  const ta = /** @type {HTMLTextAreaElement} */ (/** @type {unknown} */ (campo('mna-conteudo')));
  ta.setRangeText(txt, i ?? ta.selectionStart, j ?? ta.selectionEnd, 'end');
  ta.focus();
  mudou();
}

async function receber(/** @type {FileList|null|undefined} */ arquivos) {
  for (const arq of arquivos || []) {
    toast('Enviando a imagem…', 'info');
    try {
      const url = await enviarImagem(arq, 'manual', { url: SA_URL, chave: SA_KEY });
      escrever(`\n\n![Escreva aqui o que a imagem mostra](${url})\n\n`);
    } catch (e) {
      toast(/** @type {Error} */ (e).message, 'error');
    }
  }
}

/** @param {string} id "novo" ou o id do artigo */
export async function telaEditor(id) {
  artigo = id === 'novo' ? null : await lerArtigoInteiro(id);
  if (id !== 'novo' && !artigo) throw new Error('Este artigo não existe mais.');
  if (!M.assuntos.length) throw new Error('Crie um assunto antes de escrever o primeiro artigo.');
  sujo = false;
  enderecoDaPessoa = !!artigo;
  const a = artigo;
  // Assunto e endereço são o que liga o artigo ao do sistema (e aos links dos
  // outros artigos): trocar faria a próxima importação criar um repetido.
  const doSistema = a && a.origem === 'sistema';
  corpo().innerHTML = `<div class="panel st-card mna-editor">
    <div class="section-hdr">
      <div class="section-title"><button class="btn btn-ghost btn-sm" data-acao="mnaVoltar">← Artigos</button> ${a ? 'Editar artigo' : 'Novo artigo'}</div>
      <div class="st-hdr-acoes">
        ${doSistema && a.editado ? '<button class="btn btn-ghost" data-acao="mnaRestaurar">Voltar ao texto do sistema</button>' : ''}
        <button class="btn btn-ghost" data-acao="mnaSalvar" data-publicar="false">${a && a.publicado ? 'Salvar e tirar do ar' : 'Salvar rascunho'}</button>
        <button class="btn btn-primary" data-acao="mnaSalvar" data-publicar="true">${a && a.publicado ? 'Salvar' : 'Publicar'}</button>
      </div></div>
    ${doSistema && !a.editado ? '<p class="st-dica">Este artigo veio com o sistema. Depois que você mudar o texto, as importações deixam ele como você escreveu.</p>' : ''}
    <div class="st-erro" id="mna-erro" role="alert" hidden></div>
    <div class="mna-ficha">
      <div class="form-group mna-larga"><label for="mna-titulo">Título *</label><input id="mna-titulo" maxlength="120" value="${esc(a?.titulo || '')}" placeholder="Diga a tarefa: Reservar uma unidade" data-acao-input="mnaTitulo"></div>
      <div class="form-group mna-larga"><label for="mna-resumo">Resumo</label><input id="mna-resumo" maxlength="180" value="${esc(a?.resumo || '')}" placeholder="Uma frase com o que a pessoa consegue ao fim do artigo" data-acao-input="mnaMudou"></div>
      <div class="form-group"><label for="mna-assunto">Assunto *</label><select id="mna-assunto"${doSistema ? ' disabled' : ''} data-acao-change="mnaMudou">${M.assuntos
        .map(
          c =>
            `<option value="${esc(c.id)}"${c.id === a?.categoria_id ? ' selected' : ''}>${esc(c.nome)}</option>`
        )
        .join('')}</select></div>
      <div class="form-group"><label for="mna-grupo">Grupo dentro do assunto</label><input id="mna-grupo" list="mna-grupos" maxlength="60" value="${esc(a?.grupo || '')}" placeholder="Ex.: Dia a dia" data-acao-input="mnaMudou"><datalist id="mna-grupos"></datalist></div>
      <div class="form-group"><label for="mna-termos">Outras palavras para a busca</label><input id="mna-termos" maxlength="300" value="${esc(a?.termos || '')}" placeholder="Como o cliente chamaria isto" data-acao-input="mnaMudou"></div>
      <div class="form-group"><label for="mna-autor">Autor</label><input id="mna-autor" maxlength="60" value="${esc(a?.autor || 'Equipe SIIMOB')}" data-acao-input="mnaMudou"></div>
      <div class="form-group mna-larga"><label for="mna-slug">Endereço</label><input id="mna-slug" maxlength="80" value="${esc(a?.slug || '')}"${doSistema ? ' disabled' : ''} data-acao-change="mnaSlug"><small class="st-dica" id="mna-endereco"></small></div>
    </div>
    <div class="mna-dois">
      <div>
        <div class="st-ferr">${FERRAMENTAS.map(([f, r, t]) => `<button type="button" data-acao="mnaFerramenta" data-f="${f}" title="${t}">${r}</button>`).join('')}
          <label class="st-ferr-img" title="Também dá para colar um print ou arrastar o arquivo">Imagem<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-acao-change="mnaImagem"></label></div>
        <textarea id="mna-conteudo" class="st-conteudo" aria-label="Texto do artigo" data-acao-input="mnaMudou" data-acao-paste="mnaColar" data-acao-drop="mnaSoltar" placeholder="Comece dizendo para que serve. Depois, um título para cada parte, os passos numerados e a imagem logo abaixo do passo. Print da tela: é só colar.">${esc(a?.conteudo || '')}</textarea>
      </div>
      <div class="st-previa mna-previa" id="mna-previa" aria-label="Como fica"></div>
    </div></div>`;
  previa();
}

async function salvar(/** @type {boolean} */ publicar) {
  const erro = /** @type {HTMLElement} */ (document.getElementById('mna-erro'));
  const diz = (/** @type {string} */ m) => {
    erro.textContent = m;
    erro.hidden = !m;
    if (m) erro.scrollIntoView({ block: 'center' });
  };
  const v = (/** @type {string} */ c) => campo('mna-' + c).value.trim();
  const slug = slugDe(v('slug') || v('titulo'));
  if (!v('titulo')) return diz('Escreva o título.');
  if (!slug) return diz('O endereço do artigo ficou vazio.');
  if (publicar && !v('conteudo')) return diz('Escreva o texto antes de publicar.');
  /** @type {Record<string, any>} */
  const dados = {
    categoria_id: campo('mna-assunto').value,
    slug,
    titulo: v('titulo'),
    resumo: v('resumo') || null,
    grupo: v('grupo') || null,
    termos: v('termos') || null,
    autor: v('autor') || 'Equipe SIIMOB',
    conteudo: v('conteudo'),
    publicado: publicar
  };
  const btns = /** @type {NodeListOf<HTMLButtonElement>} */ (
    corpo().querySelectorAll('[data-acao=mnaSalvar]')
  );
  btns.forEach(b => (b.disabled = true));
  try {
    if (artigo) await mudar(T, artigo.id, dados);
    else {
      const irmaos = M.artigos.filter(x => x.categoria_id === dados.categoria_id);
      await criar(T, { ...dados, ordem: irmaos.reduce((m, x) => Math.max(m, x.ordem), 0) + 10 });
    }
    sujo = false;
    toast(publicar ? 'Artigo no ar' : 'Salvo, fora do ar', 'success');
    await irPara('');
    await pintar(true);
  } catch (e) {
    diz('Não consegui salvar: ' + /** @type {Error} */ (e).message);
    btns.forEach(b => (b.disabled = false));
  }
}

async function restaurar() {
  if (
    !artigo ||
    !confirm('Trocar o seu texto pelo que veio com o sistema? O que você escreveu neste artigo se perde.')
  )
    return;
  try {
    await voltarAoSistema(artigo);
    sujo = false;
    toast('Artigo com o texto do sistema', 'success');
    await pintar(true);
  } catch (e) {
    toast(/** @type {Error} */ (e).message, 'error');
  }
}
