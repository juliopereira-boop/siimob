// ─── Venda › Dossiê › Contrato ───────────────────────────────────────────
// E a assinatura eletrônica.
import {
  aberta,
  assinaturaAoMudar,
  assinaturaEnviar,
  assinaturaHTML,
  assinaturaLista,
  assinaturaOpcoes
} from '../../../../modules/assinatura/painel.js';
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { ACEITA_DOC, recusaDoDocumento } from '../../../../shared/utils/documento.js';
import { esc } from '../../../../shared/utils/texto.js';
import { dataBR, dataHoraBR, mensagemErro, toast } from '../../base.js';
import { G } from '../../estado.js';
import { ehGestor, perm, podeEditarNaSituacao, tituloDe } from '../../regras.js';
import { montarRodape, renderDossie } from './dossie.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  assinarContrato: el => assinarContrato(el.dataset.id),
  baixarContrato: el => baixarContrato(el.dataset.id),
  criarContrato: () => criarContrato(),
  marcarAssinado: el => marcarAssinado(el.dataset.id)
});

// Contratos e assinaturas chegam depois do dossiê: quem não usa assinatura
// eletrônica não espera por ela.
export async function carregarAssinaturas(id, reler = false) {
  const h = { headers: A1.headers() };
  if (reler) {
    const ct = await fetch(`${A1.rest('a1_co_contratos')}?comercial_id=eq.${id}&order=versao.desc`, h)
      .then(r => r.json())
      .catch(() => null);
    if (!G.atual || G.atual.id !== id) return;
    if (Array.isArray(ct)) G.atualContratos = ct;
  }
  const [op, lista] = await Promise.all([
    G.assinaturaOpcoes || assinaturaOpcoes(),
    assinaturaLista(
      'comercial',
      G.atualContratos.map(c => c.id)
    )
  ]);
  G.assinaturaOpcoes = op;
  if (!G.atual || G.atual.id !== id) return;
  G.atualAssinaturas = lista;
  if (G.abaDossie === 'contrato' && (reler || op.length || lista.length)) renderContratos();
  if (reler) montarRodape();
}
// Só a lista: o formulário de novo contrato pode estar no meio do preenchimento.
function renderContratos() {
  const el = document.getElementById('ct-lista');
  if (el) el.innerHTML = linhasDeContrato();
}

/** Compradores da pré-análise, com o e-mail do cadastro quando a pessoa pode ver. */
async function compradores() {
  const ps = (G.atual.origem_snapshot || {}).participantes || [];
  const ids = ps.map(p => p.pessoa_id).filter(Boolean);
  const cad = ids.length
    ? await A1.buscarPorIds(`${A1.rest('a1_pa_pessoas')}?select=id,email`, 'id', ids).catch(() => [])
    : [];
  const email = Object.fromEntries((Array.isArray(cad) ? cad : []).map(p => [p.id, p.email || '']));
  return ps.map(p => ({ nome: p.nome || '', email: email[p.pessoa_id] || '', papel: 'comprador' }));
}
async function assinarContrato(id) {
  const c = G.atualContratos.find(x => x.id === id);
  if (!c) return;
  const co = G.atual;
  const pessoas = await compradores();
  if (G.atual !== co) return;
  assinaturaEnviar({
    origem: 'comercial',
    contratoId: id,
    titulo: `Contrato ${tituloDe(co)}${co.unidade ? `, unidade ${co.unidade}` : ''}`.slice(0, 120),
    opcoes: G.assinaturaOpcoes || [],
    pessoas,
    aoEnviar: msg => {
      toast(msg, 'success');
      carregarAssinaturas(co.id, true);
    }
  });
}
assinaturaAoMudar(async () => {
  if (G.atual) await carregarAssinaturas(G.atual.id, true);
});

// co_contrato existe exatamente para isto e não era lida por ninguém: quem
// vende não carimba o próprio contrato como assinado, senão exigir contrato
// assinado numa transição deixa de ser exigência. Era analisar_credito, que
// é a decisão de CRÉDITO — outra coisa.
const podeAssinarContrato = () => ehGestor() || perm('gerente') || perm('co_contrato');

function linhasDeContrato() {
  const podeAssinar = podeAssinarContrato();
  const eletronica = podeAssinar && (G.assinaturaOpcoes || []).length > 0;
  return (
    G.atualContratos
      .map(c => {
        const minhas = G.atualAssinaturas.filter(a => a.contrato_id === c.id);
        const correndo = minhas.some(aberta);
        const encerrado = c.status === 'ASSINADO' || c.status === 'CANCELADO';
        const pdf = /\.pdf$/i.test(c.storage_key || '');
        return `
    <div class="linha">
      <div><div class="nm">Versão ${c.versao}
        <span class="pill ${c.status === 'ASSINADO' ? 'ok' : c.status === 'CANCELADO' ? 'no' : 'wt'}">${esc(c.status)}</span></div>
        <div class="mt">${esc(dataHoraBR(c.criado_em))}${c.provedor ? ' · ' + esc(c.provedor) : ''}${
          c.assinado_em ? ' · assinado em ' + esc(dataBR(c.assinado_em)) : ''
        }${eletronica && !encerrado && !pdf ? ' · para assinar pelo sistema, registre o contrato com o PDF' : ''}</div></div>
      <div style="display:flex;gap:.4rem;flex-wrap:wrap;justify-content:flex-end">
        ${c.storage_key ? `<button class="btn btn-ghost btn-sm" data-acao="baixarContrato" data-id="${esc(c.id)}">Abrir</button>` : ''}
        ${
          podeAssinar && !encerrado && !correndo
            ? `<button class="btn ${eletronica && pdf ? 'btn-ghost' : 'btn-primary'} btn-sm" data-acao="marcarAssinado" data-id="${esc(c.id)}">Marcar assinado</button>`
            : ''
        }
        ${
          eletronica && pdf && !encerrado && !correndo
            ? `<button class="btn btn-primary btn-sm" data-acao="assinarContrato" data-id="${esc(c.id)}">Enviar para assinatura</button>`
            : ''
        }
      </div>
    </div>${minhas.map(assinaturaHTML).join('')}`;
      })
      .join('') || '<div class="sub">Nenhum contrato registrado.</div>'
  );
}

export function dosContrato() {
  const pode = podeEditarNaSituacao(G.atual.situacao_id);
  const podeAssinar = podeAssinarContrato();
  return `
    <div id="ct-lista">${linhasDeContrato()}</div>
    ${
      pode
        ? `
      <div class="sec-title">Novo contrato</div>
      <div class="fgrid">
        <div class="fg"><label>Situação</label>
          <select id="ct-status">
            <option value="EM_CONFECCAO">Em confecção</option>
            <option value="GERADO">Gerado</option>
            <option value="AGUARDANDO_ASSINATURA">Aguardando assinatura</option>
          </select></div>
        <div class="fg"><label>Provedor de assinatura</label>
          <input id="ct-prov" placeholder="ex.: Clicksign, D4Sign"></div>
        <div class="fg full"><label>Arquivo (opcional)</label><input type="file" id="ct-arq" accept="${ACEITA_DOC}"></div>
      </div>
      <div style="margin-top:.8rem"><button class="btn btn-primary btn-sm" id="btn-ct" data-acao="criarContrato">Registrar contrato</button></div>`
        : ''
    }
    ${
      podeAssinar
        ? ''
        : `<div class="aviso i" style="margin-top:.9rem">Marcar um contrato como
      <strong>assinado</strong> é de quem tem permissão para isso. Se quem vende pudesse carimbar
      sozinho, a exigência de contrato assinado deixaria de ser exigência.</div>`
    }`;
}

async function criarContrato() {
  const btn = document.getElementById('btn-ct');
  btn.disabled = true;
  btn.textContent = 'Registrando…';
  try {
    const arq = document.getElementById('ct-arq').files[0];
    let chave = null;
    if (arq) {
      const recusa = recusaDoDocumento(arq);
      if (recusa) throw new Error(recusa);
      const limpo = arq.name.replace(/[^\w.\-]+/g, '_').slice(-80);
      chave = `${G.user.tenant_id}/comercial/${G.atual.id}/${Date.now()}_${limpo}`;
      if (!(await A1.storageUpload('case-documents', chave, arq)))
        throw new Error('Falha no envio do arquivo.');
    }
    const res = await fetch(A1.rest('a1_co_contratos'), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        comercial_id: G.atual.id,
        versao: (G.atualContratos[0] ? G.atualContratos[0].versao : 0) + 1,
        status: document.getElementById('ct-status').value,
        provedor: document.getElementById('ct-prov').value || null,
        storage_key: chave
      })
    });
    if (!res.ok) throw new Error(await mensagemErro(res, 'Não foi possível registrar o contrato.'));
    G.atualContratos.unshift((await res.json())[0]);
    toast('Contrato registrado.', 'success');
    montarRodape();
    renderDossie();
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    const b = document.getElementById('btn-ct');
    if (b) {
      b.disabled = false;
      b.textContent = 'Registrar contrato';
    }
  }
}

async function marcarAssinado(id) {
  const res = await fetch(`${A1.rest('a1_co_contratos')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ status: 'ASSINADO', assinado_em: new Date().toISOString() })
  });
  if (!res.ok) {
    toast(await mensagemErro(res, 'Não foi possível marcar como assinado.'), 'error');
    return;
  }
  const c = G.atualContratos.find(x => x.id === id);
  if (c) {
    c.status = 'ASSINADO';
    c.assinado_em = new Date().toISOString();
  }
  toast('Contrato marcado como assinado.', 'success');
  montarRodape();
  renderDossie();
}

async function baixarContrato(id) {
  const c = G.atualContratos.find(x => x.id === id);
  if (!c || !c.storage_key) return;
  const url = await A1.storageSignedUrl('case-documents', c.storage_key, 60);
  if (url) window.open(url, '_blank', 'noopener');
  else toast('Não foi possível abrir o arquivo.', 'error');
}
