// @ts-check
// ─── Superadmin › Manual ─────────────────────────────────────────────────────
//
// O manual que a lâmpada do sistema abre (/manual) é gerenciado só aqui:
//   /superadmin/manual                 lista.js     os artigos
//   /superadmin/manual/assuntos        assuntos.js  as categorias
//   /superadmin/manual/artigo/<id>     editor.js    escrever ("novo" cria)
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { carregarManual } from './dados.js';
import { telaAssuntos } from './assuntos.js';
import { podeSair, telaEditor } from './editor.js';
import { telaLista } from './lista.js';

let tela = '';
/** @type {() => void} */ let gravarEndereco = () => {};

acoes({
  mnaTela: el => irPara(el.dataset.t || '')
});

export const corpo = () => /** @type {HTMLElement} */ (document.getElementById('mna-corpo'));

/** A tela aberta, como aparece no endereço. Com texto, prepara a próxima abertura. */
export function manualVista(/** @type {string=} */ nova) {
  if (nova !== undefined) tela = nova;
  return tela;
}

/** Trocar de aba com um artigo aberto e não salvo pergunta antes. */
export const podeTrocarDeAba = () => podeSair();

/** Troca de tela dentro da aba. */
export async function irPara(/** @type {string} */ nova) {
  if (!podeSair()) return;
  tela = nova;
  gravarEndereco();
  await pintar();
}

/** Abre a aba. @param {() => void} gravar */
export async function manualAbrir(gravar) {
  gravarEndereco = gravar;
  const div = /** @type {HTMLElement} */ (document.getElementById('satab-manual'));
  if (!div.dataset.montado) {
    div.dataset.montado = '1';
    div.innerHTML = `<div class="st-cab">
        <div><div class="section-title">Manual de uso</div>
          <div class="st-sub">O que aparece em siimob.com/manual, aberto pela lâmpada do sistema. Muda no ar assim que você salva.</div></div>
        <div class="st-seg" role="tablist">
          <button data-acao="mnaTela" data-t="" role="tab">Artigos</button>
          <button data-acao="mnaTela" data-t="assuntos" role="tab">Assuntos</button>
        </div>
      </div><div id="mna-corpo"></div>`;
  }
  corpo().innerHTML = '<div class="st-vazio">Carregando…</div>';
  await pintar(true);
}

/** Desenha a tela atual. @param {boolean=} recarregar busca o banco de novo */
export async function pintar(recarregar) {
  const abas = /** @type {NodeListOf<HTMLElement>} */ (
    document.querySelectorAll('#satab-manual .st-seg button')
  );
  const ligada = tela === 'assuntos' ? 'assuntos' : '';
  abas.forEach(b => b.classList.toggle('on', b.dataset.t === ligada));
  try {
    if (recarregar) await carregarManual();
    const [nome, id] = tela.split('/');
    if (nome === 'assuntos') telaAssuntos();
    else if (nome === 'artigo') await telaEditor(id || 'novo');
    else telaLista();
  } catch (e) {
    corpo().innerHTML = `<div class="st-erro">${esc(/** @type {Error} */ (e).message)}</div>`;
  }
}
