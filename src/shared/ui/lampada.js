// @ts-check
// ─── A lâmpada do cabeçalho: ajuda sempre à mão ──────────────────────────────
//
// Fica no canto esquerdo da faixa de busca, em todas as telas do sistema. Acende
// quando o mouse chega perto; no clique, o fundo desfoca e escurece um pouco e
// abre um menu pequeno. Hoje o menu tem uma linha (o Manual de uso); a próxima
// entra em OPCOES e mais nada muda.
//
// É um <dialog> aberto com showModal(): o navegador cuida do Esc, do foco preso
// lá dentro e de voltar o foco para a lâmpada ao fechar.
import { acoes } from './acoes.js';

acoes({
  a1LampadaAbrir: el => abrirLampada(el),
  a1LampadaFechar: () => fecharLampada(),
  // O diálogo ocupa a tela toda e é ele o fundo desfocado: clique que não caiu
  // no menu é clique no fundo.
  a1LampadaFundo: (el, ev) => {
    if (ev.target === el) fecharLampada();
  }
});

const LIVRO =
  '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 21H20v-3"/><path d="M8.5 7.5h7M8.5 11h5"/>';

const OPCOES = [
  {
    rotulo: 'Manual de uso',
    ajuda: 'Passo a passo, com imagens',
    endereco: '/manual',
    icone: LIVRO
  }
];

// A cúpula, o filamento e a rosca são peças separadas: ao acender, a cúpula
// enche de luz e o filamento muda de cor, a rosca continua metal.
const LAMPADA = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path class="sb-lampada-cupula" d="M12 2.6a6.9 6.9 0 0 0-4.3 12.3c.8.7 1.3 1.5 1.5 2.4h5.6c.2-.9.7-1.7 1.5-2.4A6.9 6.9 0 0 0 12 2.6z"/>
  <path class="sb-lampada-fio" d="M9.7 10.2l1.5 1.5.8-1.5.8 1.5 1.5-1.5M12 11.9v5.2"/>
  <path class="sb-lampada-rosca" d="M9.6 19.4h4.8M10.6 21.5h2.8"/></svg>`;

/** O que o cabeçalho põe na faixa de busca. */
export function lampadaMarcacao() {
  return `
    <button class="sb-lampada" type="button" id="sb-lampada" aria-haspopup="dialog" title="Ajuda"
      aria-label="Ajuda e manual de uso" data-acao="a1LampadaAbrir">${LAMPADA}</button>
    <dialog class="sb-lampada-tela" id="sb-lampada-tela" aria-label="Ajuda" data-acao="a1LampadaFundo">
      <div class="sb-lampada-menu">
        <button class="sb-lampada acesa" type="button" aria-label="Fechar a ajuda"
          data-acao="a1LampadaFechar">${LAMPADA}</button>
        <nav class="sb-lampada-lista" aria-label="Ajuda">${OPCOES.map(
          o => `
          <a class="sb-lampada-item" href="${o.endereco}" target="_blank" rel="noopener" data-acao="a1LampadaFechar">
            <span class="sb-lampada-icone"><svg viewBox="0 0 24 24" width="19" height="19" fill="none"
              stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"
              aria-hidden="true">${o.icone}</svg></span>
            <span><strong>${o.rotulo}</strong><small>${o.ajuda}</small></span></a>`
        ).join('')}
        </nav>
      </div>
    </dialog>`;
}

function tela() {
  return /** @type {HTMLDialogElement | null} */ (document.getElementById('sb-lampada-tela'));
}

function abrirLampada(/** @type {HTMLElement} */ botao) {
  const d = tela();
  if (!d || d.open) return;
  // O menu nasce exatamente em cima da lâmpada: ela parece continuar ali, acesa,
  // enquanto o resto da página desfoca.
  const c = botao.getBoundingClientRect();
  d.style.setProperty('--lampada-x', `${c.left}px`);
  d.style.setProperty('--lampada-y', `${c.top}px`);
  d.showModal();
  /** @type {HTMLElement | null} */ (d.querySelector('.sb-lampada-item'))?.focus({ preventScroll: true });
}

function fecharLampada() {
  tela()?.close();
}
