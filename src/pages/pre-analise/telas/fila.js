// ─── Pré-análise › Listagem ──────────────────────────────────────────────
// /pre-analise/listagem: a fila com o prazo.
import { a1PainelPreAnalise } from '../../../modules/paineis/paineis.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { a1VistaDaURL } from '../../../shared/ui/modulo-shell.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { dataBR, mascaraDoc, soDigitos } from '../base.js';
import { G } from '../estado.js';
import {
  corSituacao,
  nomeCorretor,
  nomeEmpr,
  nomeSituacao,
  podeVerSituacao,
  situacaoAbreVenda,
  sla
} from '../regras.js';
import { renderAndamento } from './andamento.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  aplicarVista,
  filtradas,
  renderVista
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  filtrarSla: el => filtrarSla(el.dataset.n),
  renderVista: () => renderVista()
});

// ─── fila ────────────────────────────────────────────────────────────────────
function filtrarSla(n) {
  G.filtroSla = n;
  ['todos', 'ok', 'at', 'ex'].forEach(k => {
    const b = document.getElementById('sla-' + k);
    if (b) b.classList.toggle('on', (k === 'todos' ? '' : k) === n);
  });
  renderVista();
}

function filtradas() {
  const q = (document.getElementById('f-busca').value || '').trim().toLowerCase();
  const fs = document.getElementById('f-situacao').value;
  const fc = document.getElementById('f-corretor').value;
  const fe = document.getElementById('f-empr').value;
  const inicio = document.getElementById('f-inicio').value;
  const fim = document.getElementById('f-fim').value;
  return G.lista.filter(p => {
    const dataCriacao = p.criado_em ? p.criado_em.slice(0, 10) : '';
    if (inicio && (!dataCriacao || dataCriacao < inicio)) return false;
    if (fim && (!dataCriacao || dataCriacao > fim)) return false;
    // Situação sem nada marcado é invisível para esta pessoa.
    if (!podeVerSituacao(p.situacao_id)) return false;
    if (fs && p.situacao_id !== fs) return false;
    if (fc && p.corretor_id !== fc) return false;
    if (fe && p.empreendimento_id !== fe) return false;
    if (G.filtroSla && sla(p).nivel !== G.filtroSla) return false;
    if (q) {
      const t = G.titulares[p.id];
      const alvo = [p.codigo, p.unidade, t && t.nome, t && t.documento, nomeEmpr(p.empreendimento_id)]
        .join(' ')
        .toLowerCase();
      // A comparação só por dígitos serve para achar o CPF digitado sem
      // pontuação. Só vale quando o que foi digitado TEM dígito: sem essa
      // guarda, buscar "Pedro" vira buscar "" — e "" está dentro de tudo,
      // então a busca por nome devolvia a fila inteira.
      const nums = soDigitos(q);
      if (!alvo.includes(q) && !(nums && soDigitos(alvo).includes(nums))) return false;
    }
    return true;
  });
}

// Quem manda na vista é o endereço, não uma variável desta tela. Guardar em
// global fazia a URL e o que estava na tela divergirem: o link direto abria uma
// coisa e o botão "voltar" do navegador não desfazia nada.
//
// Chamado antes de os dados chegarem, para o operador ver o quadro certo (com o
// indicador de carregando) em vez de uma faixa em branco enquanto a busca corre.
export function aplicarVista() {
  const v = a1VistaDaURL();
  const rot = { listagem: 'Listagem', dashboard: 'Dashboard' }[v] || 'Andamento';
  document.getElementById('pg-vista').textContent = rot;
  document.getElementById('vista-andamento').style.display = v === 'andamento' ? '' : 'none';
  document.getElementById('vista-listagem').style.display = v === 'listagem' ? '' : 'none';
  const pnl = document.getElementById('vista-painel');
  if (pnl) pnl.style.display = v === 'dashboard' ? '' : 'none';
  // Os filtros e a contagem sao das duas vistas de operacao. O painel tem o
  // proprio recorte de periodo, e duas barras de filtro na mesma tela dizendo
  // coisas diferentes sobre o mesmo dado e o comeco de uma ligacao ao suporte.
  ['filtros', 'kpis', 'pg-cab'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = v === 'dashboard' ? 'none' : '';
  });
  return v;
}

export function renderVista() {
  const v = aplicarVista();
  const linhas = filtradas();
  document.getElementById('fila-contagem').textContent =
    `${linhas.length} de ${G.lista.length} pré-análise${G.lista.length === 1 ? '' : 's'}`;
  renderKpis();

  if (v === 'dashboard') {
    // O painel se carrega sozinho e cuida da propria licenca. Desenhar de novo
    // a cada filtro seria refazer a consulta inteira por causa de uma busca que
    // nem e dele.
    const alvo = document.getElementById('vista-painel');
    if (alvo && !alvo.dataset.pronto) {
      alvo.dataset.pronto = '1';
      a1PainelPreAnalise(alvo);
    }
    return;
  }
  if (v === 'listagem') renderFila(linhas);
  else renderAndamento(linhas);
}

function renderFila(linhas) {
  const wrap = document.getElementById('fila-wrap');
  if (!G.situacoes.length) {
    wrap.innerHTML = `<div class="vazio"><strong>A esteira ainda não foi configurada.</strong><br>
      Um gestor cria a esteira em <strong>Configurações &rsaquo; Workflow da Pré-análise</strong>.</div>`;
    return;
  }
  if (!linhas.length) {
    wrap.innerHTML = `<div class="vazio">${G.lista.length ? 'Nenhuma pré-análise com esses filtros.' : 'Nenhuma pré-análise ainda.'}</div>`;
    return;
  }
  wrap.innerHTML = `<table class="fila"><thead><tr>
      <th>Cliente</th><th>Código</th><th>Empreendimento</th><th>Corretor</th>
      <th>Situação</th><th>Prazo da etapa</th><th>Criada</th>
    </tr></thead><tbody>${linhas.map(linhaFila).join('')}</tbody></table>`;
}

function linhaFila(p) {
  const t = G.titulares[p.id];
  const s = sla(p);
  return `<tr data-acao="abrirDossie" data-id="${esc(p.id)}" tabindex="0"
             data-acao-enter="abrirDossie" data-id="${esc(p.id)}">
    <td><div class="cli">${esc(t ? t.nome : 'Sem titular')}</div>
        <div class="sub">${t && t.documento ? esc(mascaraDoc(t.documento)) : '—'}</div></td>
    <td class="cod">${esc(p.codigo || p.id.slice(0, 8))}</td>
    <td>${esc(nomeEmpr(p.empreendimento_id))}${p.unidade ? ` <span class="sub">· un. ${esc(p.unidade)}</span>` : ''}</td>
    <td>${esc(nomeCorretor(p.corretor_id))}</td>
    <td><span class="sit" style="background:${esc(corSituacao(p.situacao_id))}">${esc(nomeSituacao(p.situacao_id))}</span></td>
    <td><div class="sla ${s.cls}"><div class="sla-track"><div class="sla-fill" style="width:${s.pct.toFixed(0)}%"></div></div>
        <span class="sla-txt">${esc(s.txt)}</span></div></td>
    <td class="sub">${esc(dataBR(p.criado_em))}</td>
  </tr>`;
}

function renderKpis() {
  const total = G.lista.length;
  const conta = n => G.lista.filter(p => sla(p).nivel === n).length;
  // Pelo selo, e não pela flag: o cliente que chama a etapa de "Deferida"
  // continua tendo o número certo aqui. Era mais um lugar em que renomear uma
  // coluna do quadro zerava o indicador sem aviso.
  const aprovadas = G.lista.filter(p => situacaoAbreVenda(p.situacao_id)).length;
  document.getElementById('kpis').innerHTML = `
    <div class="kpi-card v"><div class="kpi-label">Na esteira</div><div class="kpi-value">${total}</div></div>
    <div class="kpi-card g"><div class="kpi-label">No prazo</div><div class="kpi-value">${conta('ok')}</div></div>
    <div class="kpi-card a"><div class="kpi-label">Atenção</div><div class="kpi-value">${conta('at')}</div>
         <div class="kpi-sub">passou de 75% do prazo</div></div>
    <div class="kpi-card r"><div class="kpi-label">Estourado</div><div class="kpi-value">${conta('ex')}</div></div>
    <div class="kpi-card g"><div class="kpi-label">Aprovadas</div><div class="kpi-value">${aprovadas}</div></div>`;
}
