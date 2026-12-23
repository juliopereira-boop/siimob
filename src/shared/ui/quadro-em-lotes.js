// ─── Quadro com muitos cartões, desenhado aos poucos ─────────────────────────
//
// POR QUE ESTE ARQUIVO EXISTE
// Leads, Registro, Pré-análise e Venda montavam TODOS os cartões de uma vez. Com
// três mil leads, cada redesenho parava a tela por mais de meio segundo, e quase
// tudo ficava fora da vista. O Repasse já resolvia com lotes, mas nele cada
// coluna rola sozinha; nestes quatro quem rola é a página. Aqui a coluna termina
// numa marca, e o lote seguinte entra quando a marca chega perto da tela.
//
// O número do topo da coluna, os totais e o arrastar usam a lista inteira: só o
// desenho é parcial.
//
//   `<div class="k-col-body">${emLotes('crm:' + etapa.id, lista, leadCard)}</div>`
import { esc } from '../utils/texto.js';

const LOTE = 30;
const colunas = new Map(); // chave → { lista, desenhar, feitos }
let olheiro = null;
let marcado = false;

const marca = (chave, faltam) =>
  faltam > 0 ? `<div class="k-col-mais" data-lote="${esc(chave)}">role para ver mais ${faltam}</div>` : '';

/** O HTML do começo da coluna, com a marca que puxa o resto. */
export function emLotes(chave, lista, desenhar) {
  // Redesenhar (um lead novo, um cartão movido) não pode encolher a coluna que a
  // pessoa já rolou: a página pularia para cima. O que já estava aberto continua.
  const antes = colunas.get(chave);
  const feitos = Math.min(lista.length, Math.max(LOTE, antes ? antes.feitos : 0));
  colunas.set(chave, { lista, desenhar, feitos });
  // A marca ainda não está na página: quem chamou vai colocar o HTML agora.
  if (feitos < lista.length && !marcado) {
    marcado = true;
    queueMicrotask(vigiar);
  }
  return (
    lista
      .slice(0, feitos)
      .map(x => desenhar(x))
      .join('') + marca(chave, lista.length - feitos)
  );
}

function vigiar() {
  marcado = false;
  if (!olheiro)
    olheiro = new IntersectionObserver(
      vistas => vistas.filter(v => v.isIntersecting).forEach(v => completar(v.target)),
      { rootMargin: '600px' }
    );
  olheiro.disconnect();
  document.querySelectorAll('[data-lote]').forEach(m => olheiro.observe(m));
}

function completar(el) {
  const c = colunas.get(el.dataset.lote);
  if (!c || !el.isConnected) return;
  olheiro.unobserve(el);
  const ate = Math.min(c.lista.length, c.feitos + LOTE);
  const html = c.lista
    .slice(c.feitos, ate)
    .map(x => c.desenhar(x))
    .join('');
  c.feitos = ate;
  const coluna = el.parentElement;
  el.insertAdjacentHTML('beforebegin', html);
  el.remove();
  if (ate < c.lista.length) {
    coluna.insertAdjacentHTML('beforeend', marca(el.dataset.lote, c.lista.length - ate));
    olheiro.observe(coluna.lastElementChild);
  }
}
