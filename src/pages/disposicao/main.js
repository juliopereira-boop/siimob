// ─── Disposição de unidades ──────────────────────────────────────────────────
//
// Três vistas, a rota decide: o MAPA (/disposicao: planta de cada bloco, andar
// por andar, com a situação de cada unidade), as RESERVAS (/disposicao/reservas)
// e o PAINEL do gestor (/disposicao/dashboard).
//
// O que esta tela NÃO decide: se a unidade pode ser reservada. Quem decide é
// a1_unidade_reservar, no banco, com a unidade travada; a tela só monta o
// pedido e mostra a resposta. Duas pessoas olhando a mesma unidade verde e
// clicando ao mesmo tempo é o caso normal, e o banco garante uma reserva só.
import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { motivo, rpc } from '../../modules/disposicao/dados.js';
import { A1 } from '../../shared/api/config.js';
import {
  a1HasModule,
  a1RefreshPartnerPerms,
  a1RequireAuth,
  a1RequireModule,
  a1StartHeartbeat
} from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { a1MontarShell } from '../../shared/ui/modulo-shell.js';
import { subrota } from '../../shared/ui/rota.js';
import { esc } from '../../shared/utils/texto.js';
import { $, hasPerm, podeVerPainel } from './base.js';
import { carregarBase, iniciarAoVivo, montarSelectEmp } from './dados.js';
import { G } from './estado.js';
import { abrirFicha } from './telas/ficha.js';
import { renderMapa } from './telas/mapa.js';
import { renderPainelDaTela } from './telas/painel.js';
import { abrirReservaDaPA, lerPreAnaliseDaURL, renderFaixaPA } from './telas/pela-pre-analise.js';
import { lerFluxo, renderPassoFluxo } from './telas/reserva/fluxo.js';
import { linhaNova } from './telas/reserva/reserva.js';
import { renderReservas } from './telas/reservas.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  rsAddLinha: () => {
    lerFluxo();
    G.rs.fluxo.push(linhaNova());
    renderPassoFluxo();
  }
});

// ─── Entrada ─────────────────────────────────────────────────────────────────
function vistaDaURL() {
  // O link antigo trazia ?vista=.
  const v = subrota('disposicao') || new URLSearchParams(location.search).get('vista');
  return v === 'reservas' || v === 'dashboard' ? v : 'mapa';
}

async function init() {
  try {
    G.user = a1RequireAuth();
  } catch {
    return;
  }
  await a1RefreshPartnerPerms();
  G.user = A1.user || G.user;
  try {
    await a1RequireModule('DISPOSICAO');
  } catch {
    return;
  }
  G.slug = A1.slug;
  G.vista = vistaDaURL();
  // Licença do cliente e permissão da pessoa são duas perguntas. A recusa que
  // vale é a do banco (a1_unidades_ler); esta evita a tela vazia sem motivo.
  if (!hasPerm('disp_ver')) {
    semAcesso('Ver a disposição de unidades');
    return;
  }
  if (G.vista === 'dashboard' && !podeVerPainel()) G.vista = 'mapa';
  await a1MontarShell($('shell'), { ativo: 'DISPOSICAO', vista: G.vista });
  a1StartHeartbeat('disposicao');
  // A licença da Venda decide se a reserva sem venda pode ganhar uma; a da
  // Pré-análise, se a reserva pode (ou tem de) vir de uma pré-análise.
  [G.temComercial, G.temPreAnalise] = await Promise.all([
    a1HasModule('COMERCIAL').catch(() => null),
    a1HasModule('PRE_ANALISE').catch(() => null)
  ]);
  try {
    await rpc('a1_disposicao_atualizar', {});
    if (G.vista === 'mapa') await lerPreAnaliseDaURL();
    await carregarBase();
  } catch (e) {
    erroTela(e);
    return;
  }
  $('dp-carregando').hidden = true;
  if (G.vista === 'reservas') {
    $('vista-reservas').hidden = false;
    renderReservas();
  } else if (G.vista === 'dashboard') {
    $('vista-dashboard').hidden = false;
    montarSelectEmp($('dp-dash-emp'), true);
    renderPainelDaTela('');
  } else {
    $('vista-mapa').hidden = false;
    renderMapa();
    renderFaixaPA();
    const alvo = new URLSearchParams(location.search).get('unidade');
    if (alvo) abrirFicha(alvo);
    else abrirReservaDaPA();
  }
  iniciarAoVivo();
}

function semAcesso(/** @type {string} */ rotulo) {
  $('dp-carregando').innerHTML =
    `<div class="dp-vazio"><b>Sem acesso à Disposição de unidades</b>` +
    `<p>O seu cadastro não tem a permissão <b>${esc(rotulo)}</b>. Peça ao gestor em ` +
    `Configurações (ou no perfil de acesso vinculado a você).</p></div>`;
}
function erroTela(/** @type {any} */ e) {
  $('dp-carregando').innerHTML =
    `<div class="dp-vazio"><b>Não consegui carregar a disposição</b><p>${esc(motivo(e && e.message))}</p></div>`;
}

init();
