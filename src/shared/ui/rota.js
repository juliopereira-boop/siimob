// @ts-check
// ─── O endereço de cada tela ─────────────────────────────────────────────────
//
// POR QUE ESTE ARQUIVO EXISTE
// Configurações tinha quarenta telas num endereço só: recarregar em Integrações
// voltava para o começo, o botão voltar do navegador saía de Configurações, e
// não havia link para mandar a alguém. Cada módulo que trocava de tela sem
// recarregar resolvia (ou não) do seu jeito. Agora é um jeito só:
//
//   /cliente/<módulo>/<tela>            /thecred/financeiro/receber
//   /cliente/<módulo>/<pasta>/<tela>    /thecred/configuracoes/leads/origens
//   /superadmin/<aba>/<tela>            /superadmin/financeiro/faturas
//
// REGRA DA CASA: tela que ocupa a página tem endereço. Modal e painel lateral
// não têm. Módulo novo cria a sua rota aqui e entra em vercel.json e em
// public/_redirects com `/:slug/<módulo>/:pasta*`.
import { A1 } from '../api/config.js';

const pedacos = () =>
  location.pathname
    .split('/')
    .filter(Boolean)
    .map(p => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });

/** O que vem depois do módulo no endereço: 'leads/origens', ou '' na entrada. */
export function subrota(/** @type {string} */ modulo) {
  const p = pedacos();
  const base = modulo.split('/');
  // O superadmin mora na raiz; o resto vem depois do apelido do cliente.
  const inicio = base[0] === 'superadmin' ? 0 : 1;
  if (!base.every((b, i) => p[inicio + i] === b)) return '';
  return p.slice(inicio + base.length).join('/');
}

/** O endereço de uma tela, pronto para href. */
export function enderecoDe(/** @type {string} */ modulo, sub = '') {
  const raiz = modulo.split('/')[0] === 'superadmin' ? '' : '/' + encodeURIComponent(A1.slug || '');
  const resto = sub ? '/' + sub.split('/').map(encodeURIComponent).join('/') : '';
  return `${raiz}/${modulo}${resto}`;
}

/**
 * A rota de um módulo que troca de tela sem recarregar a página.
 *
 * aoMudar(sub) é chamado só quando a pessoa usa voltar ou avançar: quem chama
 * ir() já está trocando a tela.
 * @param {string} modulo
 * @param {(sub: string) => void} aoMudar
 */
export function criarRota(modulo, aoMudar) {
  let atual = subrota(modulo);
  const gravar = (/** @type {'pushState'|'replaceState'} */ como, /** @type {string} */ sub) => {
    const para = enderecoDe(modulo, sub);
    atual = sub;
    if (para !== location.pathname) history[como](null, '', para);
  };
  window.addEventListener('popstate', () => {
    const agora = subrota(modulo);
    // Um link de âncora (#conteudo) também dispara popstate: a tela é a mesma.
    if (agora === atual) return;
    atual = agora;
    aoMudar(agora);
  });
  return {
    get atual() {
      return atual;
    },
    /** A pessoa abriu outra tela: entra no histórico. */
    ir: (/** @type {string} */ sub) => gravar('pushState', sub),
    /** O sistema corrigiu o endereço (link antigo, tela que não existe). */
    trocar: (/** @type {string} */ sub) => gravar('replaceState', sub),
    /** A tela pedida, aceitando o link antigo com `?vista=` e já o corrigindo. */
    inicial(/** @type {string} */ parametro) {
      const u = new URL(location.href);
      const antigo = u.searchParams.get(parametro);
      if (!atual && antigo) {
        u.searchParams.delete(parametro);
        atual = antigo;
        history.replaceState(null, '', enderecoDe(modulo, antigo) + u.search);
      }
      return atual;
    }
  };
}
