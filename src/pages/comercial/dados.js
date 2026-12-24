// ─── Venda › Carga ───────────────────────────────────────────────────────
// O que vem do banco ao abrir.
import { A1 } from '../../shared/api/config.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { G } from './estado.js';
import { renderVistas } from './telas/listagem.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  carregar
});

export async function carregar() {
  const h = { headers: A1.headers() };
  const [sit, tr, co, corr, imob, empr, emps, ccas, anas, resumoChecklist] = await Promise.all([
    fetch(`${A1.rest('a1_co_situacoes')}?ativo=is.true&order=ordem.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_co_transicoes')}?ativo=is.true`, h)
      .then(r => r.json())
      .catch(() => []),
    A1.buscarTudo(`${A1.rest('a1_comerciais')}?order=criado_em.desc`),
    fetch(`${A1.rest('a1_partners')}?type=eq.corretor&select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_partners')}?type=eq.imobiliaria&select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_developments')}?select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    // Os três cadastros que alimentam os campos de vínculo. Vêm com a carga da
    // tela para o dossiê abrir pronto — e não um seletor por vez, que é o que
    // faz o gestor esperar em cada negócio que abre.
    fetch(`${A1.rest('a1_corr_empresas')}?select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_partners')}?type=eq.cca&select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_partners')}?type=eq.analista&select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(A1.rpc('a1_checklist_resumo'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_modulo: 'COMERCIAL' })
    })
      .then(r => (r.ok ? r.json() : {}))
      .catch(() => {})
  ]);
  G.situacoes = Array.isArray(sit) ? sit : [];
  G.transicoes = Array.isArray(tr) ? tr : [];
  G.lista = co && Array.isArray(co.linhas) ? co.linhas : [];
  G.corretores = Array.isArray(corr) ? corr : [];
  G.imobiliarias = Array.isArray(imob) ? imob : [];
  G.empreendimentos = Array.isArray(empr) ? empr : [];
  G.empresas = Array.isArray(emps) ? emps : [];
  G.ccas = Array.isArray(ccas) ? ccas : [];
  G.analistas = Array.isArray(anas) ? anas : [];
  G.resumoChecklist = resumoChecklist && typeof resumoChecklist === 'object' ? resumoChecklist : {};
  await carregarTitulares();
  preencherFiltros();
  renderVistas();
}

async function carregarTitulares() {
  G.titulares = {};
  const preIds = [...new Set(G.lista.map(c => c.pre_analise_id).filter(Boolean))];
  if (!preIds.length) return;
  // Mesma armadilha da Pré-análise: in.(todos os ids) passa de 16 KB de URL por
  // volta de 450 negócios e vira 414 dentro de um catch — o titular sumia de
  // toda linha sem ninguém ver erro. buscarPorIds quebra em lotes.
  const partes = await A1.buscarPorIds(
    `${A1.rest('a1_pa_participantes')}?papel=eq.TITULAR&select=pre_analise_id,pessoa_id`,
    'pre_analise_id',
    preIds
  );
  const pessoaIds = [...new Set(partes.map(p => p.pessoa_id).filter(Boolean))];
  if (!pessoaIds.length) return;
  const pessoas = await A1.buscarPorIds(
    `${A1.rest('a1_pa_pessoas')}?select=id,nome,documento`,
    'id',
    pessoaIds
  );
  const porPessoa = Object.fromEntries(pessoas.map(p => [p.id, p]));
  const porPre = Object.fromEntries(
    partes.map(p => [p.pre_analise_id, porPessoa[p.pessoa_id]]).filter(([, p]) => !!p)
  );
  G.lista.forEach(c => {
    if (porPre[c.pre_analise_id]) G.titulares[c.id] = porPre[c.pre_analise_id];
  });
}

function preencherFiltros() {
  document.getElementById('f-situacao').innerHTML =
    '<option value="">Todas as situações</option>' +
    G.situacoes.map(s => `<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('');
  document.getElementById('f-corretor').innerHTML =
    '<option value="">Todos os corretores</option>' +
    G.corretores.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
}
