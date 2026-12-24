// ─── Editor de Workflow › O funil aberto ─────────────────────────────────
//
// Leads tem mais de um funil no mesmo module_key (Vendas, Lançamentos, Locação),
// separados pelo group_key da etapa. O editor desenhava todos juntos e a etapa
// nova nascia sem group_key: virava um funil a mais, chamado "Funil", com uma
// coluna só. Agora o quadro mostra um funil por vez, como a tela de Leads, e a
// etapa nova nasce nele.
//
// Repasse e Registro usam o group_key como regional, e não como funil: neles
// nada muda.
import { chaveDoFunil, nomeDoFunil } from '../../modules/leads/nome-do-funil.js';
import { acoes } from '../../shared/ui/acoes.js';
import { esc } from '../../shared/utils/texto.js';
import { FUNIL, MODULE, definirFunil, stages } from './estado.js';
import { closeEditPanel } from './telas/etapa.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  trocarFunil: el => {
    definirFunil(el.value);
    closeEditPanel();
  }
});

/** As etapas que o quadro mostra: em Leads, só as do funil aberto. */
export function etapasDoQuadro() {
  return MODULE === 'crm' ? stages.filter(s => chaveDoFunil(s) === FUNIL) : stages;
}

/** O group_key com que a etapa nova nasce. */
export function grupoDaEtapaNova() {
  const irma = MODULE === 'crm' ? etapasDoQuadro()[0] : null;
  return (irma && irma.group_key) || '';
}

// Mantém o funil aberto enquanto ele tiver etapa e desenha o seletor. Com um
// funil só não há o que escolher, e o seletor some.
export function acertarFunil() {
  const chaves = MODULE === 'crm' ? [...new Set(stages.map(chaveDoFunil))] : [];
  if (!chaves.includes(FUNIL)) definirFunil(chaves[0] || null);
  const sel = /** @type {HTMLSelectElement} */ (document.getElementById('wf-funil'));
  sel.style.display = chaves.length > 1 ? '' : 'none';
  sel.innerHTML = chaves
    .map(k => `<option value="${esc(k)}"${k === FUNIL ? ' selected' : ''}>${esc(nomeDoFunil(k))}</option>`)
    .join('');
}
