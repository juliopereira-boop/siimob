// ─── Repasse › Processo › Link do comprador ──────────────────────────────
// Gerar, copiar, mandar pelo WhatsApp e cancelar o link em que o comprador
// acompanha o próprio processo. A aba só existe no DOM quando a empresa ligou o
// recurso em Configurações › Repasse › Link do comprador.
import { CONTATO, lerConfig } from '../../../../modules/link-comprador/config.js';
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { fmtDT, toast } from '../../base.js';
import { G } from '../../estado.js';
import { motivoDeNaoEditar, podeEditarConferindo } from '../../regras.js';
import { fetchDocTypes } from './documentos.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lkCancelar: () => cancelar(),
  lkCopiar: () => copiar(),
  lkGerar: () => gerar(),
  lkSalvar: () => salvar()
});

const ABA = 'link';
const K = { cfg: null, link: null, caso: null };

/** Põe ou tira a aba. Sem resposta do servidor ela não aparece, e nada trava. */
export async function linkCompradorAba(c) {
  document.querySelector(`#modal-card-bg [data-mtab="${ABA}"]`)?.remove();
  const cfg = await lerConfig();
  // Enquanto a resposta vinha, a pessoa pode ter aberto outro processo.
  if (!cfg || !cfg.ligado || G.editingCaseId !== c.id) return;
  if (document.querySelector(`#modal-card-bg [data-mtab="${ABA}"]`)) return;
  K.cfg = cfg;
  const aba = document.createElement('div');
  aba.className = 'modal-tab';
  aba.textContent = 'Link do comprador';
  Object.assign(aba.dataset, { mtab: ABA, acao: 'switchModalTab', tab: ABA });
  document.querySelector('#modal-card-bg .modal-tabs').append(aba);
}

const corpo = () => document.getElementById('mc-body');
// A resposta só entra na tela se a pessoa continua nesta aba, neste processo.
const aindaAqui = id =>
  G.editingCaseId === id && !!document.querySelector(`#modal-card-bg [data-mtab="${ABA}"].active`);

export async function renderModalLink() {
  const c = G.editingCaseData || {};
  corpo().innerHTML = '<div class="spinner" style="margin:1.5rem auto;display:block"></div>';
  const [linhas, pode] = await Promise.all([
    fetch(
      `${A1.rest('a1_comprador_links')}?case_id=eq.${encodeURIComponent(c.id)}&cancelado_em=is.null&select=*`,
      { headers: A1.headers() }
    )
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null),
    podeEditarConferindo(c),
    fetchDocTypes()
  ]);
  if (!aindaAqui(c.id)) return;
  if (!Array.isArray(linhas)) {
    corpo().innerHTML = '<span class="lk-erro">Não foi possível carregar o link agora. Tente de novo.</span>';
    return;
  }
  K.caso = c;
  K.link = linhas[0] || null;
  if (!pode && !K.link) {
    corpo().innerHTML = `<p class="lk-nota">Este processo ainda não tem link. ${esc(motivoDeNaoEditar(c))}</p>`;
    return;
  }
  desenhar(pode);
}

// ── Pendências ──────────────────────────────────────────────────────────────
const anexados = () =>
  new Set((K.caso.documents || []).map(d => String((d && d.type) || '').trim()).filter(Boolean));

// Os tipos de documento do Repasse que ainda não foram anexados. O obrigatório
// já vem marcado no link novo; no link que existe, vale o que foi escolhido.
function pendencias() {
  const tem = anexados();
  const tipos = (G.docTypes || [])
    .filter(t => t && (t.module || 'repasse') === 'repasse' && String(t.active) !== 'false')
    .map(t => ({ nome: String(t.name || '').trim(), obrigatorio: String(t.obrigatorio) === 'true' }))
    .filter(t => t.nome && !tem.has(t.nome));
  const escolhidas = K.link ? K.link.pendentes || [] : tipos.filter(t => t.obrigatorio).map(t => t.nome);
  const nomes = tipos.map(t => t.nome);
  return {
    tipos: nomes,
    escolhidas: new Set(escolhidas),
    // O que a equipe escreveu à mão, sem o que já foi entregue.
    outras: escolhidas.filter(n => !nomes.includes(n) && !tem.has(n))
  };
}

function formulario() {
  const p = pendencias();
  return `
    <fieldset class="lk-pend"><legend>O que falta o comprador entregar</legend>
      ${p.tipos
        .map(
          (n, i) =>
            `<label><input type="checkbox" class="lk-doc" id="lk-doc-${i}" value="${esc(n)}" ${p.escolhidas.has(n) ? 'checked' : ''}> ${esc(n)}</label>`
        )
        .join('')}
      <div class="form-group full"><label for="lk-outras">${p.tipos.length ? 'Outras pendências, uma por linha' : 'Uma pendência por linha'}</label>
        <textarea id="lk-outras" rows="2">${esc(p.outras.join('\n'))}</textarea></div>
      <p class="lk-nota">Documento anexado ao processo com o mesmo tipo sai da lista do comprador sozinho.</p>
    </fieldset>
    <div class="form-group full"><label for="lk-recado">Recado para o comprador (opcional)</label>
      <textarea id="lk-recado" rows="2" maxlength="500">${esc((K.link && K.link.recado) || '')}</textarea></div>`;
}
function lerFormulario() {
  const marcadas = [...document.querySelectorAll('.lk-doc:checked')].map(i => i.value);
  const outras = document
    .getElementById('lk-outras')
    .value.split('\n')
    .map(x => x.trim())
    .filter(Boolean);
  return {
    pendentes: [...new Set([...marcadas, ...outras])],
    recado: document.getElementById('lk-recado').value.trim() || null
  };
}

// ── O que aparece ───────────────────────────────────────────────────────────
const endereco = () => `${location.origin}/acompanhar#${K.link.token}`;

function mensagem() {
  const nome = String(K.caso.client_name || '')
    .trim()
    .split(/\s+/)[0];
  const n = nome ? nome[0].toUpperCase() + nome.slice(1).toLowerCase() : '';
  return `Olá${n ? ', ' + n : ''}! Por este link você acompanha o seu processo e vê o que falta entregar:\n${endereco()}\nPara abrir, digite os 4 últimos números do seu CPF.`;
}
// Sem telefone no processo, o WhatsApp abre e a pessoa escolhe o contato.
function zap() {
  const n = String(K.caso.client_phone || '').replace(/\D/g, '');
  const para = n.length >= 10 ? (n.length <= 11 ? '55' + n : n) : '';
  return `https://wa.me/${para}?text=${encodeURIComponent(mensagem())}`;
}

// O que o comprador lê hoje. A mesma conta que a1_comprador_ver faz no banco.
function oQueEleVe() {
  const { etapas, fases } = K.cfg;
  const alvo = etapas[K.caso.stage_id];
  if (alvo === CONTATO) return 'Nesta etapa o comprador vê só o aviso para falar com a sua equipe.';
  const f = fases.find(x => x.id === alvo);
  return f
    ? `O comprador vê a fase "${f.nome}".`
    : 'Esta etapa não tem fase: o comprador continua vendo a última fase por onde passou.';
}

function estado() {
  if (K.link.erros >= 15) return 'Travado: o CPF foi digitado errado muitas vezes. Gere outro link.';
  if (new Date(K.link.expira_em) < new Date()) return 'Vencido. Gere outro link para o comprador.';
  return '';
}

function desenhar(pode) {
  const l = K.link;
  const parado = l && estado();
  const cpf = String(K.caso.client_cpf || '').replace(/\D/g, '');
  if (!l) {
    corpo().innerHTML =
      cpf.length === 11
        ? `<p class="lk-nota">O comprador abre o link no celular, digita os 4 últimos números do CPF e vê em que fase está e o que falta entregar. CPF, renda, valores e observações não aparecem. ${esc(oQueEleVe())}</p>
      ${formulario()}
      <div class="lk-acoes"><button type="button" class="btn btn-primary" id="lk-gerar" data-acao="lkGerar">Gerar link</button></div>`
        : `<p class="lk-nota">Para gerar o link, preencha o CPF do comprador na aba Dados e salve. É com ele que o comprador se identifica.</p>`;
    return;
  }
  const acessos = l.acessos
    ? `Aberto ${l.acessos} ${l.acessos === 1 ? 'vez' : 'vezes'}, a última em ${esc(fmtDT(l.ultimo_acesso))}.`
    : 'O comprador ainda não abriu.';
  corpo().innerHTML = `
    ${
      parado
        ? `<p class="lk-parado">${esc(parado)}</p>`
        : `<div class="form-group full"><label for="lk-url">Link do comprador</label>
      <div class="lk-url"><input id="lk-url" readonly value="${esc(endereco())}">
        <button type="button" class="btn btn-ghost" data-acao="lkCopiar">Copiar</button>
        <a class="btn btn-primary" id="lk-zap" href="${esc(zap())}" target="_blank" rel="noopener noreferrer">Enviar pelo WhatsApp</a></div></div>`
    }
    <p class="lk-nota">${acessos} Vale até ${esc(fmtDT(l.expira_em))}.${l.criado_por ? ` Gerado por ${esc(l.criado_por)}.` : ''} ${esc(oQueEleVe())}</p>
    ${
      pode
        ? `${formulario()}
    <div class="lk-acoes">
      ${parado ? '' : '<button type="button" class="btn btn-primary" id="lk-salvar" data-acao="lkSalvar">Atualizar o que ele vê</button>'}
      <button type="button" class="btn ${parado ? 'btn-primary' : 'btn-ghost'}" id="lk-gerar" data-acao="lkGerar">Gerar outro link</button>
      <button type="button" class="btn btn-ghost" id="lk-cancelar" data-acao="lkCancelar">Cancelar link</button>
    </div>`
        : ''
    }`;
}

// ── Ações ───────────────────────────────────────────────────────────────────
const MOTIVOS = {
  comprador_desligado: 'O link do comprador está desligado em Configurações.',
  comprador_sem_permissao: 'Seu acesso não inclui editar processos. Peça ao gestor.',
  comprador_sem_cpf: 'Preencha o CPF do comprador na aba Dados e salve.',
  comprador_processo_fechado: 'Processo arquivado não gera link.',
  comprador_recado_longo: 'O recado passa de 500 letras.',
  comprador_pendencias_demais: 'São mais de 30 pendências. Junte algumas.',
  comprador_link_cancelado: 'Este link já foi cancelado. Abra a aba de novo.',
  processo_nao_encontrado: 'Este processo não está mais no seu acesso.'
};
async function recusa(res) {
  if (!res) return 'Sem resposta do servidor. Nada mudou.';
  const m = await res
    .json()
    .then(j => String((j && j.message) || ''))
    .catch(() => '');
  return MOTIVOS[m] || 'Não foi possível concluir. Nada mudou.';
}
async function enviar(botao, url, opcoes) {
  const b = document.getElementById(botao);
  if (b.disabled) return null;
  b.disabled = true;
  const id = K.caso.id;
  const res = await fetch(url, opcoes).catch(() => null);
  if (!res || !res.ok) {
    toast(await recusa(res), 'error');
    b.disabled = false;
    return null;
  }
  const dado = await res.json().catch(() => null);
  return aindaAqui(id) ? { dado } : null;
}

async function gerar() {
  if (K.link && !estado() && !confirm('O link atual para de funcionar na hora. Gerar outro?')) return;
  const f = lerFormulario();
  const r = await enviar('lk-gerar', A1.rpc('a1_comprador_gerar'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({ p_case: K.caso.id, p_pendentes: f.pendentes, p_recado: f.recado })
  });
  if (!r) return;
  K.link = r.dado;
  desenhar(true);
  toast('Link gerado', 'success');
}

const mudar = (botao, corpoPatch) =>
  enviar(botao, `${A1.rest('a1_comprador_links')}?id=eq.${encodeURIComponent(K.link.id)}`, {
    method: 'PATCH',
    headers: A1.returnHeaders(),
    body: JSON.stringify(corpoPatch)
  });

async function salvar() {
  const r = await mudar('lk-salvar', lerFormulario());
  if (!r) return;
  // Lista vazia: a política escondeu a linha, então nada foi gravado.
  if (!r.dado || !r.dado[0]) {
    toast('Nada foi gravado. Abra a aba de novo.', 'error');
    return renderModalLink();
  }
  K.link = r.dado[0];
  desenhar(true);
  toast('Página do comprador atualizada', 'success');
}

async function cancelar() {
  if (!confirm('O comprador não abre mais este link. Cancelar?')) return;
  const r = await mudar('lk-cancelar', { cancelado_em: new Date().toISOString() });
  if (!r) return;
  if (!r.dado || !r.dado[0]) {
    toast('Nada foi cancelado. Abra a aba de novo.', 'error');
    return renderModalLink();
  }
  K.link = null;
  desenhar(true);
  toast('Link cancelado', 'success');
}

async function copiar() {
  const campo = document.getElementById('lk-url');
  try {
    await navigator.clipboard.writeText(campo.value);
    toast('Link copiado', 'success');
  } catch {
    // Navegador que nega a área de transferência: deixa selecionado para o Ctrl+C.
    campo.select();
    toast('Selecionamos o link. Copie com Ctrl+C.', 'info');
  }
}
