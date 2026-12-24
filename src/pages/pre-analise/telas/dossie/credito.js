// ─── Pré-análise › Dossiê › Crédito ──────────────────────────────────────
// E a ficha de aprovação em PDF.
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import {
  brl,
  dataHoraBR,
  mascaraDoc,
  mascaraMoeda,
  mensagemErro,
  paraCentavos,
  toast,
  valorEmReais
} from '../../base.js';
import { carregar } from '../../dados.js';
import { G } from '../../estado.js';
import { nomeEmpr, perm } from '../../regras.js';
import { abrirDossie } from './dossie.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  gerarFichaAprovacao: () => gerarFichaAprovacao(),
  moedaDoCredito: el => {
    mascaraMoeda(el);
    somarCredito();
  },
  salvarCredito: () => salvarCredito()
});

export function dosCredito() {
  const podeAnalisar = perm('analisar_credito');
  const rendaDeclarada = G.atualPart.reduce((s, pt) => s + (Number(pt.renda_declarada) || 0), 0);
  const avaliacaoInicial =
    G.atual && G.atual.valor_avaliacao_inicial != null ? Number(G.atual.valor_avaliacao_inicial) : null;
  const hist = G.atualCred
    .map(
      c => `
    <div class="linha">
      <div><div class="nm">Versão ${c.versao}
        <span class="pill ${c.status === 'APROVADO' ? 'ok' : c.status === 'REPROVADO' ? 'no' : c.status === 'INVALIDADA' ? 'no' : 'wt'}">${esc(c.status)}</span></div>
        <div class="mt">${esc(dataHoraBR(c.criado_em))}${c.motivo ? ' · ' + esc(c.motivo) : ''}</div></div>
      <div style="text-align:right">
        <div class="nm">${esc(brl(c.valor_total))}</div>
        <div class="mt">${c.prestacao ? esc(brl(c.prestacao)) + '/mês' : ''}${c.prazo_meses ? ' · ' + c.prazo_meses + 'm' : ''}</div></div>
    </div>`
    )
    .join('');

  if (!podeAnalisar) {
    return `<div class="aviso i">Você não tem permissão para registrar decisão de crédito.
      Quem vende não aprova — é a permissão <strong>Analisar crédito e documentos</strong> que libera esta aba.</div>
      ${hist || '<div class="sub">Nenhuma decisão registrada.</div>'}`;
  }
  const prox = (G.atualCred[0] ? G.atualCred[0].versao : 0) + 1;
  return `
    ${hist ? `<div class="sec-title" style="margin-top:0">Decisões anteriores</div>${hist}` : ''}
    ${G.atualCred.some(c => c.status === 'APROVADO') ? `<div style="margin-bottom:.9rem"><button type="button" class="btn btn-ghost btn-sm" data-acao="gerarFichaAprovacao">Ficha de aprovação (PDF)</button></div>` : ''}
    <div class="sec-title">Nova decisão — versão ${prox}</div>
    <div class="aviso i">Decisão não se edita: cada análise cria uma versão nova, e a anterior fica no histórico.
      O total tem de fechar com a soma de financiado + subsídio + FGTS.</div>
    <div class="fgrid">
      <div class="fg"><label>Resultado</label>
        <select id="c-status"><option value="APROVADO">Aprovado</option><option value="PENDENTE">Pendente</option>
          <option value="REPROVADO">Reprovado</option><option value="EM_ANALISE">Em análise</option></select></div>
      <div class="fg"><label>Renda familiar considerada (R$)</label><input id="c-renda" value="${esc(valorEmReais(rendaDeclarada))}" inputmode="decimal" data-acao-input="mascaraMoeda"></div>
      <div class="fg"><label>Valor financiado (R$)</label><input id="c-fin" inputmode="decimal" data-acao-input="moedaDoCredito"></div>
      <div class="fg"><label>Subsídio (R$)</label><input id="c-sub" inputmode="decimal" data-acao-input="moedaDoCredito"></div>
      <div class="fg"><label>FGTS (R$)</label><input id="c-fgts" inputmode="decimal" data-acao-input="moedaDoCredito"></div>
      <div class="fg"><label>Total (soma)</label><input id="c-total" disabled></div>
      <div class="fg"><label>Valor de avaliação (R$)</label>
        <input id="c-aval" value="${avaliacaoInicial == null ? '' : esc(valorEmReais(avaliacaoInicial))}"
          inputmode="decimal" data-acao-input="mascaraMoeda" ${avaliacaoInicial == null ? '' : 'disabled'}>
        ${avaliacaoInicial == null ? '' : '<div class="sub" style="margin-top:.25rem">informado na abertura da pré-análise</div>'}</div>
      <div class="fg"><label>Prestação (R$)</label><input id="c-prest" inputmode="decimal" data-acao-input="mascaraMoeda"></div>
      <div class="fg"><label>Prazo (meses)</label><input id="c-prazo" type="number" min="1" max="480"></div>
      <div class="fg"><label>Motivo / condicionante</label><input id="c-motivo"></div>
      <div class="fg full"><label>Justificativa</label><textarea id="c-just" rows="2"></textarea></div>
    </div>
    <div style="margin-top:1rem"><button class="btn btn-primary btn-sm" data-acao="salvarCredito">Registrar decisão</button></div>`;
}

function gerarFichaAprovacao() {
  const analise = G.atualCred.find(c => c.status === 'APROVADO');
  const pa = G.atual;
  if (!analise || !pa) {
    toast('Não há decisão aprovada para gerar a ficha.', 'error');
    return;
  }
  const titular = G.titulares[pa.id] || {};
  // Com 'noopener' o navegador abre a janela e devolve null: a ficha nunca saía,
  // e o aviso culpava o bloqueador de pop-up. A janela é escrita aqui, então
  // precisa do objeto; o vínculo de volta é cortado à mão.
  const win = window.open('', '_blank');
  if (!win) {
    toast('O navegador bloqueou a janela do PDF. Libere pop-ups para o SIIMOB e tente novamente.', 'error');
    return;
  }
  win.opener = null;
  const linha = (r, v) =>
    '<div class="linha"><span>' + esc(r) + '</span><strong>' + esc(v) + '</strong></div>';
  const estilo =
    '*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#10233f;margin:0;background:#f5f7fb}.pagina{width:210mm;min-height:297mm;margin:auto;background:#fff;padding:20mm}.cab{display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #0E8C7F;padding-bottom:12px;margin-bottom:20px}.marca{font-size:22px;font-weight:800;color:#0E8C7F}h1{font-size:22px;margin:0 0 4px}.sub{font-size:12px;color:#64748b}.sec{font-size:12px;font-weight:800;color:#0E8C7F;text-transform:uppercase;letter-spacing:.08em;margin:20px 0 8px}.grade{display:grid;grid-template-columns:1fr 1fr;gap:10px}.campo{border:1px solid #dbe2ef;border-radius:6px;padding:9px}.rot{font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700}.val{font-size:14px;font-weight:700;margin-top:3px}.linha{display:flex;justify-content:space-between;gap:15px;border-bottom:1px solid #e6ebf3;padding:9px 0;font-size:13px}.resultado{margin:18px 0;padding:12px;border-radius:7px;background:#ecfdf3;color:#166534;font-weight:800}footer{position:fixed;bottom:14mm;font-size:10px;color:#64748b}@media print{body{background:#fff}.pagina{margin:0}.nao-imprimir{display:none}}';
  const campo = (r, v) =>
    '<div class="campo"><div class="rot">' + esc(r) + '</div><div class="val">' + esc(v) + '</div></div>';
  const html =
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ficha de aprovação - ' +
    esc(titular.nome || pa.codigo || 'SIIMOB') +
    '</title><style>' +
    estilo +
    '</style></head><body><main class="pagina">' +
    '<header class="cab"><div class="marca">SIIMOB</div><div class="sub">Ficha de aprovação de crédito</div></header><h1>Ficha de aprovação</h1><div class="sub">Emitida em ' +
    esc(dataHoraBR(new Date().toISOString())) +
    '</div>' +
    '<div class="sec">Cliente e negócio</div><div class="grade">' +
    campo('Titular', titular.nome || 'Não informado') +
    campo('CPF', titular.documento ? mascaraDoc(titular.documento) : 'Não informado') +
    campo('Empreendimento', nomeEmpr(pa.empreendimento_id)) +
    campo('Unidade de interesse', pa.unidade || 'Não informada') +
    '</div>' +
    '<div class="sec">Decisão de crédito</div><div class="resultado">APROVADO · versão ' +
    esc(analise.versao) +
    '</div>' +
    linha('Renda familiar considerada', brl(analise.renda_familiar)) +
    linha('Valor financiado', brl(analise.valor_aprovado)) +
    linha('Subsídio', brl(analise.valor_subsidio)) +
    linha('FGTS', brl(analise.valor_fgts)) +
    linha('Total aprovado', brl(analise.valor_total)) +
    linha('Valor de avaliação', brl(analise.valor_avaliacao)) +
    linha('Prestação', analise.prestacao ? brl(analise.prestacao) : '—') +
    linha('Prazo', analise.prazo_meses ? analise.prazo_meses + ' meses' : '—') +
    (analise.motivo
      ? '<div class="sec">Condicionante</div><div class="campo">' + esc(analise.motivo) + '</div>'
      : '') +
    (analise.justificativa
      ? '<div class="sec">Justificativa</div><div class="campo">' + esc(analise.justificativa) + '</div>'
      : '') +
    '<footer>SIIMOB · documento gerado a partir da decisão registrada no sistema</footer><button class="nao-imprimir" onclick="window.print()" style="margin-top:24px;padding:10px 14px">Salvar/Imprimir PDF</button></main></body></html>';
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
}

function somarCredito() {
  const n = id => paraCentavos(document.getElementById(id).value) || 0;
  const t = n('c-fin') + n('c-sub') + n('c-fgts');
  document.getElementById('c-total').value = brl(t);
}

async function salvarCredito() {
  const p = G.atual,
    n = id => paraCentavos(document.getElementById(id).value);
  const fin = n('c-fin') || 0,
    sub = n('c-sub') || 0,
    fgts = n('c-fgts') || 0;
  if (!fin && !sub && !fgts) {
    toast('Informe pelo menos um valor.', 'error');
    return;
  }
  const corpo = {
    tenant_id: G.user.tenant_id,
    pre_analise_id: p.id,
    versao: (G.atualCred[0] ? G.atualCred[0].versao : 0) + 1,
    status: document.getElementById('c-status').value,
    renda_familiar: n('c-renda'),
    valor_aprovado: fin,
    valor_subsidio: sub,
    valor_fgts: fgts,
    valor_total: fin + sub + fgts,
    valor_avaliacao: n('c-aval'),
    prestacao: n('c-prest'),
    prazo_meses: parseInt(document.getElementById('c-prazo').value, 10) || null,
    motivo: document.getElementById('c-motivo').value || null,
    justificativa: document.getElementById('c-just').value || null,
    decidido_em: new Date().toISOString()
  };
  const res = await fetch(A1.rest('a1_pa_analises_credito'), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify(corpo)
  });
  if (!res.ok) {
    toast(await mensagemErro(res, 'Não foi possível registrar a decisão.', 'analisar_credito'), 'error');
    return;
  }
  const statusDecisao = corpo.status;
  G.atualCred.unshift((await res.json())[0] || corpo);
  // A aprovação pode ter avançado a etapa automaticamente no banco. Recarregar
  // evita que o dossiê diga "Aprovada" enquanto o quadro ainda mostra a coluna anterior.
  await carregar();
  await abrirDossie(p.id);
  toast(
    statusDecisao === 'APROVADO'
      ? 'Decisão registrada e processo avançado conforme o selo do workflow.'
      : 'Decisão registrada.',
    'success'
  );
}
