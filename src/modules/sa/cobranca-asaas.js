// ─── Superadmin › Assinaturas: cobrança automática pelo Asaas ────────────────
//
// O PEDIDO DO DONO
//   "vincular o siimob a uma plataforma financeira, para quem quiser pagar por
//   cartao, pix, que ele faça o controle automatico de quem nao pagar,
//   bloquear". Escolhas: Asaas; bloqueio gradual com os dias configuráveis;
//   valor = plano + módulos com valor negociado por cliente; clientes ligados
//   um a um, cada um com a data da 1ª fatura.
//
// O QUE ESTA ABA FAZ
//   - Régua: dias de aviso, alerta e bloqueio; última conferência com o Asaas
//     (sem conferência nas últimas 36 h ninguém é bloqueado); conferir agora;
//     cadastrar o aviso (webhook) no Asaas; eventos que chegaram com erro.
//   - Lista de clientes com a situação de cada um, filtro de inadimplentes.
//   - Ficha do cliente: dados de cobrança, valor sugerido (plano + módulos
//     licenciados) e valor cobrado, 1ª fatura, ligar/atualizar/desligar no
//     Asaas, prazo extra, isenção, cobrança avulsa, faturas e histórico.
//
// DE ONDE VEM
//   Banco: a1_cob_* (database/migrations/2026-12-15_cobranca_asaas.sql), pela
//   sa-proxy. Asaas: função cobranca (supabase/functions/cobranca), chamada com
//   a sessão do autenticador. Nada aqui cobra ninguém sem o botão "Ligar".
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';

/** @type {{saRest:(t:string)=>string, saHeaders:(e?:any)=>any, toast:(m:string,t?:string)=>void,
 *          chamar:(nome:string, corpo:any)=>Promise<{status:number, corpo:any}>}|null} */
let D = null;
let LISTA = /** @type {any} */ (null);
let FILTRO = 'todos';
let ERROS = /** @type {any[]} */ ([]);
let FICHA = /** @type {any} */ (null);

const $ = id => /** @type {HTMLInputElement} */ (document.getElementById(id));
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
const quando = iso => (iso ? new Date(iso).toLocaleString('pt-BR') : 'nunca');
// "1.500,50" (com vírgula: ponto é milhar) ou "1500.5" (sem vírgula: ponto é decimal)
const num = s => {
  const t = String(s == null ? '' : s).trim();
  if (!t) return null;
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  return Number.isFinite(n) ? n : NaN;
};
const hojeIso = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const linkSeguro = u => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '');

const ERROS_TXT = {
  precisa_sessao: 'Entre pelo código do autenticador para falar com o Asaas (a chave colada não serve aqui).',
  nao_autorizado: 'Sessão do superadmin vencida. Entre de novo.',
  sem_conexao: 'Sem conexão com a função de cobrança.',
  sem_dados_de_cobranca: 'Salve os dados de cobrança antes.',
  ja_ligada: 'A cobrança deste cliente já está ligada.',
  cliente_isento: 'Cliente marcado como isento: tire a isenção para ligar.',
  valor_obrigatorio: 'Informe o valor cobrado.',
  primeira_fatura_invalida: 'A data da 1ª fatura precisa ser hoje ou depois.',
  cpf_cnpj_obrigatorio: 'Informe um CPF ou CNPJ válido.',
  cpf_cnpj_invalido: 'CPF/CNPJ inválido.',
  nome_obrigatorio: 'Informe o nome para a cobrança.',
  nao_ligada: 'A cobrança deste cliente não está ligada.',
  sem_cliente_asaas: 'Este cliente ainda não existe no Asaas: ligue a cobrança antes.',
  vencimento_invalido: 'O vencimento precisa ser hoje ou depois.',
  descricao_obrigatoria: 'Descreva a cobrança (até 200 caracteres).',
  webhook_token_invalido: 'Falta o segredo ASAAS_WEBHOOK_TOKEN (32 a 255 caracteres) na função.',
  email_invalido: 'E-mail inválido.',
  dia_invalido: 'O vencimento precisa cair entre os dias 1 e 28.',
  limite_asaas: 'O Asaas pediu para esperar (limite de requisições). Tente em alguns minutos.',
  chave_ausente: 'Falta o segredo ASAAS_API_KEY na função cobranca.'
};
const msgErro = c => {
  const k =
    (c && (c.codigo === 'chave_ausente' || c.codigo === 'limite_asaas' ? c.codigo : c.erro)) || 'falha';
  if (ERROS_TXT[k]) return ERROS_TXT[k];
  if (c && c.erro === 'asaas') return `O Asaas recusou: ${c.mensagem || c.codigo}`;
  return (c && (c.mensagem || c.message || c.erro)) || 'Não foi possível concluir.';
};

const SITUACAO = {
  em_dia: ['Em dia', '#15803d', '#dcfce7'],
  aviso: ['Aviso', '#9A6008', '#FFFBEB'],
  alerta: ['Alerta', '#c2410c', '#ffedd5'],
  bloqueado: ['Bloqueado', '#ffffff', '#B8433A']
};
const FATURA = {
  RECEIVED: ['Paga', '#15803d', '#dcfce7'],
  CONFIRMED: ['Paga', '#15803d', '#dcfce7'],
  RECEIVED_IN_CASH: ['Paga (dinheiro)', '#15803d', '#dcfce7'],
  DUNNING_RECEIVED: ['Paga (negativação)', '#15803d', '#dcfce7'],
  PENDING: ['Em aberto', '#475569', '#f1f5f9'],
  OVERDUE: ['Vencida', '#b91c1c', '#fee2e2'],
  REFUNDED: ['Estornada', '#9A6008', '#FFFBEB'],
  REFUND_REQUESTED: ['Estorno pedido', '#9A6008', '#FFFBEB'],
  REFUND_IN_PROGRESS: ['Estornando', '#9A6008', '#FFFBEB'],
  CHARGEBACK_REQUESTED: ['Chargeback', '#b91c1c', '#fee2e2'],
  CHARGEBACK_DISPUTE: ['Chargeback em disputa', '#b91c1c', '#fee2e2'],
  AWAITING_CHARGEBACK_REVERSAL: ['Chargeback: aguardando', '#b91c1c', '#fee2e2'],
  AWAITING_RISK_ANALYSIS: ['Em análise', '#475569', '#f1f5f9']
};
const selo = ([rot, cor, fundo]) =>
  `<span class="cb-selo" style="color:${cor};background:${fundo}">${esc(rot)}</span>`;

acoes({
  cbFiltro: el => {
    FILTRO = el.dataset.filtro || 'todos';
    desenhar();
  },
  cbAbrir: el => abrirFicha(el.dataset.tenant || ''),
  cbFechar: () => fecharFicha(),
  cbSalvarRegua: () => salvarRegua(),
  cbConferirTodos: () => conferir(null),
  cbConferirUm: () => conferir(FICHA && FICHA.tenant_id),
  cbWebhook: () => webhook(),
  cbUsarSugerido: () => {
    if (FICHA && FICHA.sugerido) $('cb-valor').value = String(FICHA.sugerido.total).replace('.', ',');
  },
  cbSalvar: () => salvarDados(),
  cbLigar: () => ligar(),
  cbDesligar: () => desligar(),
  cbPrazo: () => prazo(),
  cbIsento: () => isento(),
  cbAvulsa: () => avulsa()
});

/** Liga o módulo ao painel (chamar uma vez). */
export function cobrancaConfigurar(deps) {
  D = deps;
}

async function rpc(nome, corpo) {
  const r = await fetch(D.saRest('rpc/' + nome), {
    method: 'POST',
    headers: D.saHeaders(),
    body: JSON.stringify(corpo || {})
  });
  const txt = await r.text();
  let j = null;
  try {
    j = txt ? JSON.parse(txt) : null;
  } catch {
    j = null;
  }
  if (!r.ok) {
    const e = new Error((j && (j.message || j.hint)) || `HTTP ${r.status}`);
    /** @type {any} */ (e).status = r.status;
    throw e;
  }
  return j;
}
async function ler(caminho) {
  const r = await fetch(D.saRest(caminho), { headers: D.saHeaders() });
  return r.ok ? r.json() : [];
}
// O nome da ação vai em `acao` no corpo do pedido à função cobranca (não é
// uma data-acao desta tela).
async function funcao(nome, extra) {
  const r = await D.chamar('cobranca', { ...(extra || {}), acao: nome });
  if (r.status >= 200 && r.status < 300 && r.corpo && !r.corpo.erro) return r.corpo;
  throw Object.assign(new Error(msgErro(r.corpo)), { corpo: r.corpo });
}
function falhou(e) {
  const m = String((e && e.message) || e);
  // Erro do banco vem com o código na mensagem (raise exception 'x').
  D.toast(ERROS_TXT[m] || m, 'error');
}

/** Lê tudo e desenha a aba. */
export async function cobrancaCarregar() {
  const alvo = document.getElementById('cb-aba');
  if (!alvo || !D) return;
  try {
    LISTA = await rpc('a1_cob_sa_lista');
    ERROS = await ler(
      'a1_cob_eventos?erro=not.is.null&order=recebido_em.desc&limit=10&select=id,evento,erro,recebido_em'
    );
  } catch (e) {
    alvo.innerHTML = `<div class="panel cb-vazio">${
      e && e.status === 404
        ? 'A cobrança automática ainda não foi instalada no banco (database/migrations/2026-12-15_cobranca_asaas.sql).'
        : 'Não foi possível ler as assinaturas: ' + esc(String((e && e.message) || e))
    }</div>`;
    return;
  }
  desenhar();
}

function situacaoDe(c) {
  const a = c.assinatura;
  if (!a || !a.ativa) return 'desligada';
  if (a.isento) return 'isento';
  return a.situacao || 'em_dia';
}

function desenhar() {
  const alvo = document.getElementById('cb-aba');
  if (!alvo || !LISTA) return;
  const cfg = LISTA.config || {};
  const clientes = Array.isArray(LISTA.clientes) ? LISTA.clientes : [];
  const conta = k => clientes.filter(c => k(situacaoDe(c))).length;
  const filtros = {
    todos: () => true,
    ligados: s => !['desligada'].includes(s),
    inadimplentes: s => ['aviso', 'alerta', 'bloqueado'].includes(s),
    bloqueados: s => s === 'bloqueado',
    desligados: s => s === 'desligada'
  };
  const visiveis = clientes.filter(c => filtros[FILTRO](situacaoDe(c)));
  const conf = cfg.ultima_sincronizacao ? new Date(cfg.ultima_sincronizacao).getTime() : 0;
  const confVelha = !conf || Date.now() - conf > 36 * 3600 * 1000;

  alvo.innerHTML = `
  <div class="panel cb-bloco">
    <div class="cb-cab"><div><div class="section-title">Régua de cobrança</div>
      <p class="cb-sub">Dias de atraso da fatura mais antiga em aberto. Faixa amarela no aviso; faixa vermelha e
      aviso no meio da tela no alerta; no bloqueio a conta é suspensa e volta sozinha quando o pagamento é
      confirmado. Só o gestor do cliente vê valores e links.</p></div></div>
    <div class="cb-regua">
      <label>Aviso a partir de <input id="cb-d-aviso" type="number" min="1" max="60" value="${esc(String(cfg.dias_aviso ?? 3))}"> dias</label>
      <label>Alerta a partir de <input id="cb-d-alerta" type="number" min="1" max="90" value="${esc(String(cfg.dias_alerta ?? 7))}"> dias</label>
      <label>Bloqueio a partir de <input id="cb-d-bloqueio" type="number" min="1" max="120" value="${esc(String(cfg.dias_bloqueio ?? 10))}"> dias</label>
      <button type="button" class="btn btn-sm" data-acao="cbSalvarRegua">Salvar régua</button>
    </div>
    <div class="cb-conf ${confVelha ? 'cb-conf-velha' : ''}">
      <span>Última conferência com o Asaas: <b>${esc(quando(cfg.ultima_sincronizacao))}</b>${
        confVelha ? ' · sem conferência nas últimas 36 h, ninguém é bloqueado (aviso e alerta continuam)' : ''
      }</span>
      <span class="cb-conf-acoes">
        <button type="button" class="btn btn-ghost btn-sm" data-acao="cbConferirTodos">Conferir agora</button>
        <button type="button" class="btn btn-ghost btn-sm" data-acao="cbWebhook">Cadastrar aviso no Asaas</button>
      </span>
    </div>
    ${
      ERROS.length
        ? `<details class="cb-erros"><summary>${ERROS.length} aviso(s) do Asaas com erro</summary><ul>${ERROS.map(
            e =>
              `<li><span class="mono">${esc(e.evento)}</span> · ${esc(e.erro)} · ${esc(quando(e.recebido_em))}</li>`
          ).join('')}</ul></details>`
        : ''
    }
  </div>

  <div class="panel cb-bloco">
    <div class="cb-filtros">${[
      ['todos', 'Todos', clientes.length],
      ['ligados', 'Cobrança ligada', conta(filtros.ligados)],
      ['inadimplentes', 'Inadimplentes', conta(filtros.inadimplentes)],
      ['bloqueados', 'Bloqueados', conta(filtros.bloqueados)],
      ['desligados', 'Sem cobrança automática', conta(filtros.desligados)]
    ]
      .map(
        ([k, rot, n]) =>
          `<button type="button" class="cb-chip${FILTRO === k ? ' on' : ''}" data-acao="cbFiltro" data-filtro="${esc(String(k))}">${esc(String(rot))} <b>${esc(String(n))}</b></button>`
      )
      .join('')}</div>
    <div class="tbl-wrap"><table>
      <thead><tr><th>Cliente</th><th>Conta</th><th>Cobrança</th><th>Valor</th><th>Em aberto</th><th>Próx. vencimento</th><th>Último pagamento</th><th></th></tr></thead>
      <tbody>${
        visiveis.length
          ? visiveis
              .map(c => {
                const a = c.assinatura || {};
                const s = situacaoDe(c);
                const rot =
                  s === 'desligada'
                    ? selo(['Desligada', '#64748b', '#f1f5f9'])
                    : s === 'isento'
                      ? selo(['Isento', '#1d4ed8', '#dbeafe'])
                      : selo(SITUACAO[s] || SITUACAO.em_dia) +
                        (a.dias_atraso
                          ? ` <small class="cb-dias">${esc(String(a.dias_atraso))} d</small>`
                          : '');
                return `<tr>
                  <td><b>${esc(c.nome || '')}</b><div class="cb-slug mono">${esc(c.slug || '')}</div></td>
                  <td>${esc(c.status || '')}${a.bloqueado_pela_cobranca ? ' <small class="cb-dias">pela cobrança</small>' : ''}</td>
                  <td>${rot}</td>
                  <td>${a.valor != null ? esc(brl(a.valor)) : '-'}</td>
                  <td>${c.abertas ? `${esc(String(c.abertas))} · ${esc(brl(c.valor_aberto))}` : '-'}</td>
                  <td>${esc(dataBr(c.proximo_vencimento)) || '-'}</td>
                  <td>${esc(dataBr(c.ultimo_pagamento)) || '-'}</td>
                  <td><button type="button" class="btn btn-ghost btn-sm" data-acao="cbAbrir" data-tenant="${esc(c.tenant_id)}">Abrir</button></td>
                </tr>`;
              })
              .join('')
          : '<tr><td colspan="8" class="cb-vazio">Nenhum cliente neste filtro.</td></tr>'
      }</tbody></table></div>
  </div>`;
}

async function salvarRegua() {
  const p = {
    dias_aviso: Number($('cb-d-aviso').value),
    dias_alerta: Number($('cb-d-alerta').value),
    dias_bloqueio: Number($('cb-d-bloqueio').value)
  };
  if (!(p.dias_aviso <= p.dias_alerta && p.dias_alerta <= p.dias_bloqueio) || !(p.dias_aviso >= 1)) {
    D.toast('Os dias precisam crescer: aviso ≤ alerta ≤ bloqueio.', 'error');
    return;
  }
  try {
    await rpc('a1_cob_config_salvar', { p });
    D.toast('Régua salva. Todos os clientes foram reavaliados.', 'success');
    await cobrancaCarregar();
  } catch (e) {
    falhou(e);
  }
}

async function conferir(tenant) {
  try {
    const r = await funcao('sincronizar', tenant ? { tenant } : {});
    D.toast(
      tenant
        ? `Conferido: ${r.cobrancas ?? 0} cobrança(s) no Asaas.`
        : r.falhas
          ? `Conferência com ${r.falhas} falha(s): o bloqueio automático segue parado até uma conferência sem falha.`
          : `Conferidos ${r.clientes} cliente(s).`,
      r.falhas ? 'error' : 'success'
    );
  } catch (e) {
    falhou(e);
  }
  await cobrancaCarregar();
  if (tenant) await abrirFicha(tenant);
}

async function webhook() {
  try {
    const r = await funcao('webhook');
    D.toast(
      r.ja_existe
        ? `O aviso já estava cadastrado no Asaas${r.interrompido ? ' (FILA PARADA: reative no painel do Asaas)' : ''}.`
        : 'Aviso cadastrado no Asaas.',
      r.interrompido ? 'error' : 'success'
    );
  } catch (e) {
    falhou(e);
  }
}

// ─── Ficha do cliente ────────────────────────────────────────────────────────
async function sugerido(tenantId, planKey) {
  const [planos, precos, licencas] = await Promise.all([
    ler('a1_plans?select=key,name,price_brl'),
    ler('a1_precos?tipo=eq.modulo&select=nome,modulo_key,preco_brl,status'),
    ler(`a1_tenant_modules?tenant_id=eq.${encodeURIComponent(tenantId)}&select=module_key,expires_at`)
  ]);
  const plano = (planos || []).find(p => p.key === planKey);
  const vale = (licencas || []).filter(l => !l.expires_at || new Date(l.expires_at).getTime() > Date.now());
  const mods = vale
    .map(l => (precos || []).find(p => p.modulo_key === l.module_key && p.status === 'disponivel'))
    .filter(Boolean);
  const base = plano ? Number(plano.price_brl) : 0;
  const soma = mods.reduce((s, m) => s + Number(m.preco_brl), 0);
  return {
    plano: plano ? plano.name : planKey || 'sem plano',
    base,
    modulos: mods.map(m => ({ nome: m.nome, preco: Number(m.preco_brl) })),
    total: Math.round((base + soma) * 100) / 100
  };
}

async function abrirFicha(tenantId) {
  if (!LISTA) return;
  const c = (LISTA.clientes || []).find(x => x.tenant_id === tenantId);
  if (!c) return;
  const [faturas, historico, sug] = await Promise.all([
    ler(`a1_cob_faturas?tenant_id=eq.${encodeURIComponent(tenantId)}&order=vencimento.desc&limit=36`),
    ler(`a1_cob_historico?tenant_id=eq.${encodeURIComponent(tenantId)}&order=em.desc&limit=20`),
    sugerido(tenantId, c.plano).catch(() => null)
  ]);
  FICHA = { tenant_id: tenantId, cliente: c, a: c.assinatura || {}, sugerido: sug, faturas, historico };
  desenharFicha();
}

function fecharFicha() {
  const d = /** @type {HTMLDialogElement|null} */ (document.getElementById('cb-ficha'));
  if (d) d.close();
  FICHA = null;
}

function desenharFicha() {
  const { cliente: c, a, sugerido: sug, faturas, historico } = FICHA;
  let d = /** @type {HTMLDialogElement|null} */ (document.getElementById('cb-ficha'));
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'cb-ficha';
    d.className = 'cb-ficha';
    document.body.appendChild(d);
  }
  const ligada = !!(a.ativa && a.asaas_subscription_id);
  const primeiraPadrao = a.primeira_fatura || '';
  d.innerHTML = `
  <div class="cb-f-cab">
    <div><div class="cb-f-titulo">${esc(c.nome || '')}</div>
      <div class="cb-f-sub">${
        ligada
          ? `Cobrança ligada${a.isento ? ' · isento' : ''} · ${selo(SITUACAO[a.situacao] || SITUACAO.em_dia)}${
              a.dias_atraso ? ` ${esc(String(a.dias_atraso))} dia(s) de atraso` : ''
            }`
          : 'Cobrança automática desligada'
      } · conta ${esc(c.status || '')}${a.bloqueado_pela_cobranca ? ' (bloqueada pela cobrança)' : ''}</div></div>
    <button type="button" class="modal-close" data-acao="cbFechar" aria-label="Fechar">&#x2715;</button>
  </div>
  <div class="cb-f-corpo">
    <section><h4>Dados da cobrança</h4>
      <div class="cb-grade">
        <label class="cb-larga">Nome / razão social<input id="cb-nome" maxlength="120" value="${esc(a.nome || c.nome || '')}"></label>
        <label>CPF ou CNPJ<input id="cb-doc" inputmode="numeric" maxlength="18" value="${esc(a.cpf_cnpj || c.cnpj || '')}"></label>
        <label>E-mail do financeiro<input id="cb-email" type="email" maxlength="120" value="${esc(a.email || c.email || '')}"></label>
        <label>Celular<input id="cb-fone" inputmode="tel" maxlength="20" value="${esc(a.telefone || c.telefone || '')}"></label>
        <label>1ª fatura (vencimento)<input id="cb-primeira" type="date" min="${esc(hojeIso())}" value="${esc(primeiraPadrao)}"${ligada ? ' disabled' : ''}></label>
      </div>
      <div class="cb-valores">
        <div class="cb-sug">${
          sug
            ? `<b>Sugerido pela tabela: ${esc(brl(sug.total))}</b><small>${esc(sug.plano)} ${esc(brl(sug.base))}${
                sug.modulos.length
                  ? ' + ' + sug.modulos.map(m => `${esc(m.nome)} ${esc(brl(m.preco))}`).join(' + ')
                  : ''
              }</small><button type="button" class="btn btn-ghost btn-xs" data-acao="cbUsarSugerido">Usar este valor</button>`
            : '<small>Não foi possível calcular o valor da tabela.</small>'
        }</div>
        <label>Valor cobrado / mês (R$)<input id="cb-valor" inputmode="decimal" value="${a.valor != null ? esc(String(a.valor).replace('.', ',')) : ''}"></label>
        <label class="cb-larga">Negociação / desconto (anotação interna)<input id="cb-obs" maxlength="300" value="${esc(a.observacao || '')}"></label>
      </div>
      <div class="cb-botoes">
        <button type="button" class="btn btn-ghost" data-acao="cbSalvar">${ligada ? 'Salvar e atualizar no Asaas' : 'Salvar dados'}</button>
        ${
          ligada
            ? '<button type="button" class="btn btn-ghost cb-perigo" data-acao="cbDesligar">Desligar cobrança</button>'
            : '<button type="button" class="btn btn-primary" data-acao="cbLigar">Ligar cobrança no Asaas</button>'
        }
      </div>
    </section>

    <section><h4>Exceções</h4>
      <div class="cb-grade">
        <label>Prazo extra até (não passa do aviso)<input id="cb-carencia" type="date" value="${esc(a.carencia_ate || '')}"></label>
        <div class="cb-linha"><button type="button" class="btn btn-ghost btn-sm" data-acao="cbPrazo">Salvar prazo</button></div>
        <div class="cb-linha cb-larga"><label class="cb-check"><input id="cb-isento" type="checkbox"${a.isento ? ' checked' : ''}> Isento (não entra na régua; não liga cobrança)</label>
          <button type="button" class="btn btn-ghost btn-sm" data-acao="cbIsento">Salvar isenção</button></div>
      </div>
    </section>

    <section><h4>Cobrança avulsa</h4>
      <div class="cb-grade">
        <label>Valor (R$)<input id="cb-av-valor" inputmode="decimal"></label>
        <label>Vencimento<input id="cb-av-venc" type="date" min="${esc(hojeIso())}"></label>
        <label class="cb-larga">Descrição<input id="cb-av-desc" maxlength="200" placeholder="Ex.: Implantação e treinamento"></label>
      </div>
      <div class="cb-botoes"><button type="button" class="btn btn-ghost" data-acao="cbAvulsa"${a.asaas_customer_id ? '' : ' disabled'}>Gerar cobrança avulsa</button></div>
    </section>

    <section><h4>Faturas <button type="button" class="btn btn-ghost btn-xs" data-acao="cbConferirUm"${a.asaas_customer_id ? '' : ' disabled'}>Conferir com o Asaas</button></h4>
      ${
        faturas && faturas.length
          ? `<div class="tbl-wrap"><table><thead><tr><th>Vencimento</th><th>Referente</th><th>Valor</th><th>Situação</th><th>Forma</th><th>Pago em</th><th></th></tr></thead><tbody>${faturas
              .map(f => {
                const link = linkSeguro(f.link_fatura);
                return `<tr${f.removida ? ' class="cb-removida"' : ''}>
                <td>${esc(dataBr(f.vencimento))}</td>
                <td>${esc(f.avulsa ? f.descricao || 'Avulsa' : 'Mensalidade')}</td>
                <td>${esc(brl(f.valor))}</td>
                <td>${f.removida ? selo(['Removida', '#64748b', '#f1f5f9']) : selo(FATURA[f.status] || [f.status, '#475569', '#f1f5f9'])}</td>
                <td>${esc(f.forma === 'UNDEFINED' ? '-' : f.forma || '-')}</td>
                <td>${esc(dataBr(f.pago_em)) || '-'}</td>
                <td>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">abrir</a>` : ''}</td></tr>`;
              })
              .join('')}</tbody></table></div>`
          : '<p class="cb-vazio">Nenhuma fatura ainda.</p>'
      }
    </section>

    <section><h4>Histórico</h4>
      ${
        historico && historico.length
          ? `<ul class="cb-hist">${historico
              .map(h => `<li><b>${esc(h.acao)}</b> · ${esc(quando(h.em))}</li>`)
              .join('')}</ul>`
          : '<p class="cb-vazio">Sem histórico.</p>'
      }
    </section>
  </div>`;
  if (!d.open) d.showModal();
}

function dadosDaFicha() {
  const primeira = $('cb-primeira').value || null;
  const dia = primeira ? Number(primeira.slice(8, 10)) : null;
  return {
    nome: $('cb-nome').value.trim(),
    cpf_cnpj: $('cb-doc').value.replace(/\D/g, ''),
    email: $('cb-email').value.trim(),
    telefone: $('cb-fone').value.replace(/\D/g, ''),
    valor: $('cb-valor').value,
    observacao: $('cb-obs').value.trim(),
    primeira_fatura: primeira,
    dia_vencimento: dia,
    valor_tabela: FICHA.sugerido ? FICHA.sugerido.total : null
  };
}

async function salvarLocal(extra) {
  const f = dadosDaFicha();
  const valor = num(f.valor);
  if (Number.isNaN(valor)) throw new Error('Valor cobrado inválido.');
  if (f.dia_vencimento && f.dia_vencimento > 28) throw new Error(ERROS_TXT.dia_invalido);
  const p = { ...f, valor: valor == null ? '' : String(valor), ...(extra || {}) };
  if (FICHA.a.ativa) delete p.primeira_fatura; // já ligada: a 1ª fatura é história
  return rpc('a1_cob_sa_salvar', { p_tenant: FICHA.tenant_id, p });
}

async function recarregar() {
  const t = FICHA && FICHA.tenant_id;
  await cobrancaCarregar();
  if (t) await abrirFicha(t);
}

async function salvarDados() {
  try {
    const antes = Number(FICHA.a.valor);
    await salvarLocal();
    if (FICHA.a.ativa && FICHA.a.asaas_subscription_id) {
      const depois = num($('cb-valor').value);
      if (
        depois !== antes &&
        !confirm(`Mudar o valor para ${brl(depois)}? Vale também para as faturas em aberto.`)
      ) {
        D.toast('Dados salvos aqui; o Asaas não foi alterado.', 'success');
        return recarregar();
      }
      await funcao('atualizar', { tenant: FICHA.tenant_id });
      D.toast('Dados salvos e atualizados no Asaas.', 'success');
    } else D.toast('Dados de cobrança salvos.', 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function ligar() {
  const f = dadosDaFicha();
  const valor = num(f.valor);
  if (!(valor > 0)) return D.toast(ERROS_TXT.valor_obrigatorio, 'error');
  if (!f.primeira_fatura || f.primeira_fatura < hojeIso())
    return D.toast(ERROS_TXT.primeira_fatura_invalida, 'error');
  if (f.dia_vencimento > 28) return D.toast(ERROS_TXT.dia_invalido, 'error');
  if (
    !confirm(
      `Ligar a cobrança de ${FICHA.cliente.nome}?\n\n` +
        `Assinatura mensal de ${brl(valor)}, 1ª fatura em ${dataBr(f.primeira_fatura)} e depois todo dia ${f.dia_vencimento}.\n` +
        `O cliente recebe a fatura do Asaas (Pix, boleto ou cartão) e entra na régua de cobrança.`
    )
  )
    return;
  try {
    await salvarLocal();
    const r = await funcao('ligar', { tenant: FICHA.tenant_id });
    D.toast(
      `Cobrança ligada${r.ambiente === 'sandbox' ? ' (ASAAS SANDBOX, ambiente de teste)' : ''}.`,
      'success'
    );
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function desligar() {
  if (
    !confirm(
      `Desligar a cobrança de ${FICHA.cliente.nome}?\n\nA assinatura é removida no Asaas (sem novas faturas) e, se a conta estiver bloqueada pela cobrança, ela é liberada.`
    )
  )
    return;
  try {
    await funcao('desligar', { tenant: FICHA.tenant_id });
    D.toast('Cobrança desligada.', 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function prazo() {
  try {
    await rpc('a1_cob_sa_salvar', {
      p_tenant: FICHA.tenant_id,
      p: { carencia_ate: $('cb-carencia').value || null }
    });
    D.toast(
      $('cb-carencia').value
        ? 'Prazo extra salvo: até lá o cliente não passa do aviso.'
        : 'Prazo extra removido.',
      'success'
    );
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function isento() {
  const v = $('cb-isento').checked;
  try {
    await rpc('a1_cob_sa_salvar', { p_tenant: FICHA.tenant_id, p: { isento: v } });
    D.toast(v ? 'Cliente isento: fora da régua.' : 'Isenção retirada.', 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function avulsa() {
  const valor = num($('cb-av-valor').value);
  const vencimento = $('cb-av-venc').value;
  const descricao = $('cb-av-desc').value.trim();
  if (!(valor > 0)) return D.toast(ERROS_TXT.valor_obrigatorio, 'error');
  if (!vencimento || vencimento < hojeIso()) return D.toast(ERROS_TXT.vencimento_invalido, 'error');
  if (!descricao) return D.toast(ERROS_TXT.descricao_obrigatoria, 'error');
  if (!confirm(`Gerar cobrança avulsa de ${brl(valor)} para ${dataBr(vencimento)}?`)) return;
  try {
    await funcao('avulsa', { tenant: FICHA.tenant_id, valor, vencimento, descricao });
    D.toast('Cobrança avulsa gerada.', 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}
