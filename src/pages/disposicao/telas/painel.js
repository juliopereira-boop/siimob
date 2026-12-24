// ─── Disposição › Dashboard ──────────────────────────────────────────────
// /disposicao/dashboard
import { carregar, motivo, precosVigentes } from '../../../modules/disposicao/dados.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { $, nomeCorretor } from '../base.js';
import { G } from '../estado.js';
import { renderPainel } from '../painel.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  trocarEmpreendimentoPainel: el => renderPainelDaTela(el.value)
});

// ─── Painel ──────────────────────────────────────────────────────────────────
export async function renderPainelDaTela(/** @type {string} */ empId) {
  const alvo = $('dp-painel');
  alvo.innerHTML = '<div class="dp-vazio">Montando o painel…</div>';
  try {
    const [unidades, itens, eventos] = await Promise.all([
      carregar.unidades(empId || null),
      carregar.itens(
        G.mapas.filter(m => m.ativo && (!empId || m.empreendimento_id === empId)).map(m => m.id)
      ),
      carregar.eventosDesde(new Date(Date.now() - 400 * 864e5).toISOString())
    ]);
    renderPainel(alvo, {
      unidades,
      preco: precosVigentes(G.mapas, itens),
      reservas: G.reservas.filter(r => !empId || r.empreendimento_id === empId),
      eventos: eventos.filter((/** @type {any} */ e) => !empId || e.empreendimento_id === empId),
      empreendimentos: G.empreendimentos,
      corretores: G.corretores,
      nomeCorretor
    });
  } catch (e) {
    alvo.innerHTML = `<div class="dp-vazio">${esc(motivo(/** @type {any} */ (e).message))}</div>`;
  }
}
