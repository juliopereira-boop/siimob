// ─── Pré-análise › Dossiê › Dados ────────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { dataHoraBR, mensagemErro, toast } from '../../base.js';
import { G } from '../../estado.js';
import { mandaNaCarteira, nivelNaSituacao, nomeCorretor, perm, sla } from '../../regras.js';
import { ROT_SITUACAO_UN, carregarUnidadesCad, opcoesCorretor } from '../assistente.js';
import { renderVista } from '../fila.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  roteamentoDeAnalistasAtivo,
  salvarDados
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  emprDoDossie: () => emprDoDossie(),
  salvarDados: () => salvarDados()
});

export function dosDados() {
  const p = G.atual,
    s = sla(p);
  const podeEditar = perm('pa_editar') && nivelNaSituacao(p.situacao_id) === 'editar';
  return `
    <div class="fgrid">
      <div class="fg"><label>Empreendimento</label>
        <select id="d-empr" ${podeEditar ? '' : 'disabled'}${G.temDisposicao ? ' data-acao-change="emprDoDossie"' : ''}>${G.empreendimentos
          .map(
            e =>
              `<option value="${esc(e.id)}" ${e.id === p.empreendimento_id ? 'selected' : ''}>${esc(e.name)}</option>`
          )
          .join('')}</select></div>
      <div class="fg" id="d-unidade-wrap">${campoUnidadeDoDossie(p, p.empreendimento_id, podeEditar)}</div>
      <div class="fg"><label>Imobiliária</label>
        <select id="d-imob" ${podeEditar && mandaNaCarteira() ? '' : 'disabled'}><option value="">—</option>${G.imobiliarias
          .map(
            i =>
              `<option value="${esc(i.id)}" ${i.id === p.imobiliaria_id ? 'selected' : ''}>${esc(i.name)}</option>`
          )
          .join('')}</select></div>
      <div class="fg"><label>Validade da pré-análise</label>
        <input id="d-vence" type="date" value="${esc((p.vence_em || '').slice(0, 10))}" ${podeEditar ? '' : 'disabled'}></div>
      <!-- Trocar o corretor é redistribuir carteira: gestor e gerente, e mais
           ninguém. Quem impõe é o gatilho a1_pa_guarda_update; aqui o campo
           deixa de ser um <input disabled> que não deixava nem o gestor mexer. -->
      <div class="fg"><label>Corretor</label>${
        podeEditar && mandaNaCarteira()
          ? `<select id="d-corretor">${opcoesCorretor(G.corretores, p.corretor_id)}</select>`
          : `<input value="${esc(nomeCorretor(p.corretor_id))}" disabled>`
      }</div>
      ${campoEmpresa(p, podeEditar)}
      ${campoCorrespondente(p, podeEditar)}
      ${campoAnalista(p, podeEditar)}
      <div class="fg"><label>Criada em</label><input value="${esc(dataHoraBR(p.criado_em))}" disabled></div>
      <div class="fg full"><label>Prazo desta etapa</label>
        <div class="sla ${s.cls}" style="padding:.35rem 0">
          <div class="sla-track"><div class="sla-fill" style="width:${s.pct.toFixed(0)}%"></div></div>
          <span class="sla-txt">${esc(s.txt)}</span></div>
        <div class="sub">na situação desde ${esc(dataHoraBR(p.situacao_em))}</div></div>
    </div>
    ${podeEditar ? `<div style="margin-top:1rem"><button class="btn btn-primary btn-sm" data-acao="salvarDados">Salvar dados</button></div>` : ''}`;
}

// ─── Os três campos de gente ─────────────────────────────────────────────────
//
// Empresa correspondente, usuário correspondente e analista acompanham o
// processo em todos os módulos (menos Lead). Aqui eles são vinculativos de
// verdade: empresa_id é o que a1_pa_visivel() usa para decidir se o
// correspondente enxerga o processo, e não um rótulo.
export function opcoesDe(lista, escolhido, vazio) {
  return (
    `<option value="">${esc(vazio)}</option>` +
    lista
      .map(
        x => `<option value="${esc(x.id)}" ${x.id === escolhido ? 'selected' : ''}>${esc(x.name)}</option>`
      )
      .join('')
  );
}

// Trocar a empresa é redistribuir carteira, igual a trocar o corretor: o
// gatilho a1_pa_guarda_update recusa com 'redistribuir_carteira_e_do_gestor'.
// Deixar o seletor aberto para o corretor derrubaria o PATCH INTEIRO, levando
// junto os campos que ele pode salvar — e o erro nem falaria de empresa.
function campoEmpresa(p, podeEditar) {
  const roteia = roteamentoDeAnalistasAtivo();
  const nome = (G.empresasCorr.find(e => e.id === p.empresa_id) || {}).name || '—';
  if (roteia || !(podeEditar && mandaNaCarteira()))
    return `<div class="fg"><label>Empresa correspondente</label>
      <select id="d-empresa" disabled>${opcoesDe(G.empresasCorr, p.empresa_id, nome === '—' ? '—' : nome)}</select></div>`;
  return `<div class="fg"><label>Empresa correspondente</label>
    <select id="d-empresa">${opcoesDe(G.empresasCorr, p.empresa_id, '— sem empresa —')}</select></div>`;
}

function campoCorrespondente(p, podeEditar) {
  const roteia = roteamentoDeAnalistasAtivo();
  return `<div class="fg"><label>Usuário correspondente</label>
    <select id="d-correspondente" ${podeEditar && !roteia ? '' : 'disabled'}>${opcoesDe(
      G.correspondentes,
      p.correspondente_id,
      '— sem correspondente —'
    )}</select></div>`;
}

// CICLO DE DISTRIBUIÇÃO — a decisão é do banco; a tela só espelha a trava.
//
// O dono pediu: quando o Roteamento de Analistas estiver ativo E configurado,
// quem escolhe o analista é ele, e o campo fica BLOQUEADO na tela. Um campo
// editável ao lado de um roteador automático é uma briga que ninguém ganha:
// o operador escolhe, o roteador reescreve, e os dois ficam achando que o outro
// está errado.
//
export function roteamentoDeAnalistasAtivo() {
  return G.roteamentoAnalistas === true;
}

function campoAnalista(p, podeEditar) {
  // Coluna ainda não criada no banco deste cliente: melhor campo ausente do que
  // campo que derruba o salvamento. Ver a sonda em carregar().
  if (!G.temColunaAnalista) return '';
  const roteia = roteamentoDeAnalistasAtivo();
  return `<div class="fg"><label>Analista</label>
    <select id="d-analista" ${podeEditar && !roteia ? '' : 'disabled'}>${opcoesDe(
      G.analistas,
      p.analista_id,
      '— sem analista —'
    )}</select>
    ${roteia ? `<div class="sub" style="margin-top:.25rem">Responsável definido automaticamente pelo Ciclo de Distribuição.</div>` : ''}</div>`;
}

// A unidade no dossiê. Com a Disposição e fichas no empreendimento, é a mesma
// escolha do cadastro (a ficha); sem isso, o texto de sempre. Trocar o
// empreendimento redesenha só este campo, sem perder o resto do que foi editado.
function campoUnidadeDoDossie(
  /** @type {any} */ p,
  /** @type {string} */ empId,
  /** @type {boolean} */ podeEditar
) {
  const rot = '<label>Unidade de interesse</label>';
  const texto = `${rot}<input id="d-unidade" value="${esc(empId === p.empreendimento_id ? p.unidade || '' : '')}" ${podeEditar ? '' : 'disabled'}>`;
  if (!G.temDisposicao || !('unidade_id' in p)) return texto;
  const lista = G.unidadesCad[empId];
  if (lista === undefined || lista === 'carregando') {
    carregarUnidadesCad(empId).then(() => {
      const alvo = document.getElementById('d-unidade-wrap');
      const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById('d-empr'));
      if (alvo && G.atual === p && sel && sel.value === empId)
        alvo.innerHTML = campoUnidadeDoDossie(p, empId, podeEditar);
    });
    return `${rot}<select disabled><option>carregando unidades…</option></select>`;
  }
  if (!Array.isArray(lista) || !lista.length) return texto;
  const atual = empId === p.empreendimento_id ? p.unidade_id : null;
  return `${rot}<select id="d-unidade-id" ${podeEditar ? '' : 'disabled'}><option value="">— sem unidade —</option>${lista
    .map((/** @type {any} */ u) => {
      const livre = u.status === 'disponivel' || u.id === atual;
      const st =
        u.status !== 'disponivel' ? ' · ' + /** @type {any} */ (ROT_SITUACAO_UN[u.status] || u.status) : '';
      return `<option value="${esc(u.id)}"${u.id === atual ? ' selected' : ''}${livre ? '' : ' disabled'}>${esc(u.codigo)}${u.tipologia ? ' · ' + esc(u.tipologia) : ''}${esc(st)}</option>`;
    })
    .join('')}</select>`;
}
function emprDoDossie() {
  const p = G.atual;
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById('d-empr'));
  const alvo = document.getElementById('d-unidade-wrap');
  if (!p || !sel || !alvo) return;
  alvo.innerHTML = campoUnidadeDoDossie(p, sel.value, !sel.disabled);
}

async function salvarDados() {
  const p = G.atual;
  const corpo = {
    empreendimento_id: document.getElementById('d-empr').value,
    imobiliaria_id: document.getElementById('d-imob').value || null,
    vence_em: document.getElementById('d-vence').value || null
  };
  // A unidade: a ficha (o banco grava o código dela no texto) ou o texto. Com
  // texto livre, o vínculo com a ficha antiga sai: as duas não podem divergir.
  const selUn = /** @type {HTMLSelectElement|null} */ (document.getElementById('d-unidade-id'));
  const txtUn = /** @type {HTMLInputElement|null} */ (document.getElementById('d-unidade'));
  if (selUn && !selUn.disabled) {
    corpo.unidade_id = selUn.value || null;
    const u = selUn.value
      ? (G.unidadesCad[corpo.empreendimento_id] || []).find((/** @type {any} */ x) => x.id === selUn.value)
      : null;
    corpo.unidade = u ? u.codigo : null;
  } else if (txtUn && !txtUn.disabled) {
    corpo.unidade = txtUn.value || null;
    if ('unidade_id' in p && p.unidade_id) corpo.unidade_id = null;
  }
  // Só vai no corpo quando o campo existe — mandar corretor_id sem poder
  // trocá-lo derrubaria o PATCH inteiro em 'redistribuir_carteira_e_do_gestor'.
  const selCorretor = document.getElementById('d-corretor');
  if (selCorretor) corpo.corretor_id = selCorretor.value || null;
  // Mesma regra para os três campos de gente: só entra no corpo o campo que
  // ESTÁ na tela e está habilitado. Campo ausente é coluna que o banco deste
  // cliente ainda não tem (o SQL é rodado à mão, e a tela sobe antes); campo
  // desabilitado é decisão que não é desta pessoa — o analista sob Roteamento,
  // por exemplo. Mandar qualquer um dos dois derruba o PATCH inteiro, e o
  // gestor perde também as alterações que PODIA fazer.
  [
    ['d-empresa', 'empresa_id'],
    ['d-correspondente', 'correspondente_id'],
    ['d-analista', 'analista_id']
  ].forEach(([id, coluna]) => {
    const el = document.getElementById(id);
    if (el && !el.disabled) corpo[coluna] = el.value || null;
  });
  const res = await fetch(`${A1.rest('a1_pre_analises')}?id=eq.${p.id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(corpo)
  });
  if (!res.ok) {
    toast(await mensagemErro(res, 'Não foi possível salvar.', 'pa_editar'), 'error');
    return;
  }
  Object.assign(p, corpo);
  toast('Dados salvos.', 'success');
  renderVista();
}
