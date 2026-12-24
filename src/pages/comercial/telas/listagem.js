// ─── Venda › Listagem ────────────────────────────────────────────────────
// /comercial/listagem: a fila com o prazo.
import { a1PainelComercial } from '../../../modules/paineis/paineis.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { brl, soDigitos } from '../base.js';
import { G } from '../estado.js';
import {
  corSituacao,
  nomeCorretor,
  nomeEmpr,
  nomeSituacao,
  podeVerSituacao,
  sla,
  tituloDe,
  valorDe
} from '../regras.js';
import { renderAndamento } from './andamento.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  aplicarVista,
  filtradas
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  filtrarSla: el => filtrarSla(el.dataset.n),
  renderVistas: () => renderVistas()
});

export function aplicarVista() {
  document.getElementById('vista-andamento').style.display = G.vista === 'andamento' ? '' : 'none';
  document.getElementById('vista-listagem').style.display = G.vista === 'listagem' ? '' : 'none';
  const _pnl = document.getElementById('vista-painel');
  if (_pnl) {
    _pnl.style.display = G.vista === 'dashboard' ? '' : 'none';
    if (G.vista === 'dashboard' && !_pnl.dataset.pronto) {
      _pnl.dataset.pronto = '1';
      a1PainelComercial(_pnl);
    }
  }
  // A barra de filtro e das vistas de operacao; o painel tem o proprio recorte.
  ['filtros', 'kpis', 'pg-cab'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = G.vista === 'dashboard' ? 'none' : '';
  });
}

function filtrarSla(n) {
  G.filtroSla = n;
  ['todos', 'ok', 'at', 'ex'].forEach(k => {
    const b = document.getElementById('sla-' + k);
    if (b) b.classList.toggle('on', (k === 'todos' ? '' : k) === n);
  });
  renderVistas();
}

function filtradas() {
  const q = (document.getElementById('f-busca').value || '').trim().toLowerCase();
  const fs = document.getElementById('f-situacao').value;
  const fc = document.getElementById('f-corretor').value;
  const inicio = document.getElementById('f-inicio').value;
  const fim = document.getElementById('f-fim').value;
  return G.lista.filter(c => {
    const dataCriacao = c.criado_em ? c.criado_em.slice(0, 10) : '';
    if (inicio && (!dataCriacao || dataCriacao < inicio)) return false;
    if (fim && (!dataCriacao || dataCriacao > fim)) return false;
    // Situação sem nada marcado é invisível para esta pessoa.
    if (!podeVerSituacao(c.situacao_id)) return false;
    if (fs && c.situacao_id !== fs) return false;
    if (fc && c.corretor_id !== fc) return false;
    if (G.filtroSla && sla(c).nivel !== G.filtroSla) return false;
    if (q) {
      const alvo = [c.codigo, c.unidade, tituloDe(c), nomeEmpr(c.empreendimento_id)].join(' ').toLowerCase();
      const nums = soDigitos(q);
      if (!alvo.includes(q) && !(nums && soDigitos(alvo).includes(nums))) return false;
    }
    return true;
  });
}

// As duas vistas mostram o MESMO recorte, então são desenhadas juntas: trocar
// de vista é só trocar qual delas aparece, sem esperar por outra renderização e
// sem risco de uma ficar com o filtro antigo.
export function renderVistas() {
  const linhas = filtradas();
  document.getElementById('fila-contagem').textContent =
    `${linhas.length} de ${G.lista.length} negócio${G.lista.length === 1 ? '' : 's'}`;
  renderKpis();
  // Só a vista do endereço: a outra é outra página, e montar as duas a cada
  // filtro dobrava o trabalho.
  if (G.vista === 'listagem') renderListagem(linhas);
  else if (G.vista !== 'dashboard') renderAndamento(linhas);
}

// Sem esteira as duas vistas dizem a MESMA coisa. O Andamento é a vista que
// abre por padrão e ficava só com "não foi configurada", sem dizer a quem pedir.
export const SEM_ESTEIRA = `<div class="vazio"><strong>A esteira da Venda ainda não foi configurada.</strong><br>
  Um gestor cria a esteira em <strong>Configurações &rsaquo; Workflow da Venda</strong>.</div>`;

function renderListagem(linhas) {
  const wrap = document.getElementById('fila-wrap');
  if (!G.situacoes.length) {
    wrap.innerHTML = SEM_ESTEIRA;
    return;
  }
  if (!linhas.length) {
    wrap.innerHTML = `<div class="vazio">${
      G.lista.length
        ? 'Nenhum negócio com esses filtros.'
        : 'Nenhum negócio ainda. A Venda nasce a partir de uma pré-análise aprovada.'
    }</div>`;
    return;
  }
  wrap.innerHTML = `<table class="fila"><thead><tr>
      <th>Cliente</th><th>Código</th><th>Empreendimento</th><th>Corretor</th>
      <th>Valor aprovado</th><th>Situação</th><th>Prazo da etapa</th><th>Repasse</th>
    </tr></thead><tbody>${linhas.map(linhaFila).join('')}</tbody></table>`;
}

function linhaFila(c) {
  const s = sla(c);
  return `<tr data-acao="abrirDossie" data-id="${esc(c.id)}" tabindex="0"
             data-acao-enter="abrirDossie" data-id="${esc(c.id)}">
    <td><div class="cli">${esc(tituloDe(c))}</div></td>
    <td class="cod">${esc(c.codigo || c.id.slice(0, 8))}</td>
    <td>${esc(nomeEmpr(c.empreendimento_id))}${c.unidade ? ` <span class="sub">· un. ${esc(c.unidade)}</span>` : ''}</td>
    <td>${esc(nomeCorretor(c.corretor_id))}</td>
    <td class="val">${esc(brl(valorDe(c)))}</td>
    <td><span class="sit" style="background:${esc(corSituacao(c.situacao_id))}">${esc(nomeSituacao(c.situacao_id))}</span></td>
    <td><div class="sla ${s.cls}"><div class="sla-track"><div class="sla-fill" style="width:${s.pct.toFixed(0)}%"></div></div>
        <span class="sla-txt">${esc(s.txt)}</span></div></td>
    <td>${c.repasse_case_id ? '<span class="pill ok">criado</span>' : '<span class="pill wt">não</span>'}</td>
  </tr>`;
}

function renderKpis() {
  const conta = n => G.lista.filter(c => sla(c).nivel === n).length;
  const soma = G.lista.reduce((a, c) => a + valorDe(c), 0);
  const comRepasse = G.lista.filter(c => c.repasse_case_id).length;
  document.getElementById('kpis').innerHTML = `
    <div class="kpi-card v"><div class="kpi-label">Negócios</div><div class="kpi-value">${G.lista.length}</div></div>
    <div class="kpi-card g" style="container-type:inline-size"><div class="kpi-label">Valor em esteira</div>
      <div class="kpi-value" style="font-size:min(1.15rem,10.5cqi);white-space:nowrap">${esc(brl(soma))}</div></div>
    <div class="kpi-card a"><div class="kpi-label">Atenção</div><div class="kpi-value">${conta('at')}</div></div>
    <div class="kpi-card r"><div class="kpi-label">Estourado</div><div class="kpi-value">${conta('ex')}</div></div>
    <div class="kpi-card g"><div class="kpi-label">Repasse criado</div><div class="kpi-value">${comRepasse}</div></div>`;
}
