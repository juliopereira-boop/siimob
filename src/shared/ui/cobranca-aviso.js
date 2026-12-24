// ─── Tarja de cobrança em atraso ─────────────────────────────────────────────
// Quando o cliente tem mês em atraso, uma faixa vermelha desce do topo da tela
// pedindo contato. Ela é PARTE DA PÁGINA, não fica presa na tela: ao rolar para
// baixo ela sai junto com o resto. É esse o comportamento pedido — o aviso
// aparece, se faz notar, e não fica atrapalhando quem está trabalhando.
//
// DUAS ORIGENS, NESTA ORDEM
//   1. Cobrança automática (Asaas): quando o superadmin ligou a assinatura do
//      cliente, a1_cob_minha() diz a situação na régua (aviso, alerta,
//      bloqueado) e traz as faturas com o link de pagamento. Só gestor
//      (owner/admin) recebe; corretor e parceiro não veem valores. No ALERTA
//      (7º dia, por padrão) aparece também um aviso no meio da tela, uma vez
//      por sessão, com "Pagar agora" e "Continuar". Ver
//      database/migrations/2026-12-15_cobranca_asaas.sql.
//   2. Cobrança manual (a de sempre): a1_config key='billing', gravado pelo
//      superadmin, para quem ainda não foi ligado no Asaas.
// Ninguém aqui decide se está em atraso: o navegador só desenha o que o banco diz.
// Como a1_config é isolado por cliente na RLS, cada empresa lê apenas o
// próprio. Nenhum dado de cobrança de um cliente alcança outro.

import { A1 } from '../api/config.js';
import { esc } from '../utils/texto.js';
import { expor, exporVariavel } from '../utils/expor.js';

exporVariavel('A1Cobranca', () => A1Cobranca);
export const A1Cobranca = (() => {
  // ─── Contato da cobrança ───────────────────────────────────────────────────
  // Muda aqui e muda em todas as telas. Nada disso está espalhado no código.
  const CONTATO = {
    email: 'gestao@poupgestao.com',
    telefone: '(98) 98180-9264',
    telefoneWhats: '5598981809264', // usado no link do WhatsApp
    // true = só gestor e admin veem a tarja; false = todo mundo do cliente vê.
    // O modelo do mercado é mostrar para todos: a equipe cobra o gestor. Mas a
    // escolha é de quem cobra, não do código.
    soGestor: false
  };

  const esc = s =>
    String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const MESES = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro'
  ];

  // Mesma regra do superadmin: atraso marcado à mão, ou vencimento passado sem
  // pagamento.
  //
  // O CUIDADO QUE CUSTOU CARO NO TESTE: varrer meses para trás às cegas fazia a
  // tarja acusar "17 mensalidades em aberto desde abril de 2025" num cliente
  // que entrou este ano — porque todo mês anterior sem registro parecia
  // vencido. Cobrança errada é pior do que cobrança nenhuma. Então a varredura
  // começa no PRIMEIRO MÊS QUE TEM REGISTRO: é a data em que essa cobrança
  // passou a existir. Sem registro nenhum, só o mês corrente pode estar em
  // atraso — errar para menos, aqui, é o lado certo de errar.
  function mesesEmAtraso(billing) {
    if (!billing) return [];
    const pagos = billing.paid || {};
    const dia = parseInt(billing.due_day) || 0;
    const agora = new Date();

    const fora = Object.keys(pagos).filter(k => (pagos[k] || {}).atraso);

    if (dia) {
      const registros = Object.keys(pagos).sort();
      const inicio = registros.length
        ? registros[0]
        : `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
      for (let i = 0; i < 24; i++) {
        const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1);
        const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (chave < inicio) break; // antes da cobrança existir
        const r = pagos[chave];
        if (r && (r.paid || r.atraso)) continue; // já resolvido ou já contado
        const venc = new Date(d.getFullYear(), d.getMonth(), dia, 23, 59, 59);
        if (agora > venc) fora.push(chave);
      }
    }
    return [...new Set(fora)].sort();
  }

  function porExtenso(chave) {
    const [a, m] = String(chave).split('-');
    const i = parseInt(m, 10) - 1;
    return MESES[i] ? `${MESES[i]} de ${a}` : chave;
  }

  function estilo() {
    if (document.getElementById('a1-cob-css')) return;
    const st = document.createElement('style');
    st.id = 'a1-cob-css';
    st.textContent = `
      .a1-cob{background:#B8433A;color:#fff;text-align:center;
        padding:.85rem 1.25rem;font-size:.87rem;font-weight:700;line-height:1.5;
        box-shadow:0 2px 10px rgba(220,38,38,.28);position:relative;z-index:400;
        /* Desce do topo: a faixa nasce recolhida e abre. Como ela ocupa espaço
           de verdade no fluxo, a página inteira acompanha o movimento. */
        animation:a1CobDesce .45s cubic-bezier(.22,1,.36,1) both}
      @keyframes a1CobDesce{
        from{max-height:0;padding-top:0;padding-bottom:0;opacity:0}
        to{max-height:220px;padding-top:.85rem;padding-bottom:.85rem;opacity:1}
      }
      @media (prefers-reduced-motion:reduce){ .a1-cob{animation:none} }
      .a1-cob a{color:#fff;text-decoration:underline;font-weight:800;
        text-underline-offset:2px;white-space:nowrap}
      .a1-cob a:hover{text-decoration:none}
      .a1-cob small{display:block;font-weight:600;font-size:.76rem;
        color:rgba(255,255,255,.85);margin-top:.15rem}
      @media(max-width:640px){ .a1-cob{font-size:.8rem;padding:.75rem 1rem} }
    `;
    document.head.appendChild(st);
  }

  function desenhar(atrasados) {
    if (document.getElementById('a1-cobranca')) return;
    estilo();
    const faixa = document.createElement('div');
    faixa.id = 'a1-cobranca';
    faixa.className = 'a1-cob';
    faixa.setAttribute('role', 'alert');

    const quantos = atrasados.length;
    const detalhe =
      quantos === 1
        ? `Mensalidade de <b>${esc(porExtenso(atrasados[0]))}</b> em aberto.`
        : `<b>${quantos} mensalidades</b> em aberto (a mais antiga de ${esc(porExtenso(atrasados[0]))}).`;

    faixa.innerHTML =
      `Evite a suspensão do seu ambiente SIIMOB, entre em contato com ` +
      `<a href="mailto:${esc(CONTATO.email)}">${esc(CONTATO.email)}</a> ou ` +
      `<a href="https://wa.me/${esc(CONTATO.telefoneWhats)}" target="_blank" rel="noopener noreferrer"
         >${esc(CONTATO.telefone)}</a>` +
      `<small>${detalhe}</small>`;

    document.body.insertBefore(faixa, document.body.firstChild);
  }

  // ─── Cobrança automática (Asaas) ───────────────────────────────────────────
  const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataBr = iso => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  };
  const linkSeguro = u => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '');
  const SITUACAO = {
    paga: ['Paga', '#15803d', '#dcfce7'],
    aberta: ['Em aberto', '#475569', '#f1f5f9'],
    vencida: ['Vencida', '#b91c1c', '#fee2e2'],
    estornada: ['Estornada', '#9A6008', '#FFFBEB'],
    cancelada: ['Cancelada', '#64748b', '#f1f5f9'],
    em_analise: ['Em análise', '#475569', '#f1f5f9']
  };

  async function lerAssinatura() {
    try {
      const r = await fetch(A1.rpc('a1_cob_minha'), { method: 'POST', headers: A1.headers(), body: '{}' });
      if (!r.ok) return null; // função ainda não instalada: segue a cobrança manual
      const d = await r.json();
      return d && d.visivel ? d : null;
    } catch {
      return null;
    }
  }

  function estiloAsaas() {
    if (document.getElementById('a1-cob-asaas-css')) return;
    const st = document.createElement('style');
    st.id = 'a1-cob-asaas-css';
    st.textContent = `
      .a1-cob.a1-cob-aviso{background:#9A6008;box-shadow:0 2px 10px rgba(154,96,8,.25)}
      .a1-cob button.a1-cob-link{background:none;border:0;color:#fff;font:inherit;font-weight:800;
        text-decoration:underline;text-underline-offset:2px;cursor:pointer;padding:0;margin-left:.6rem}
      .a1-cob-dlg{border:0;border-radius:14px;padding:0;width:min(560px,calc(100% - 32px));margin:auto;
        box-shadow:0 20px 60px rgba(15,23,42,.35);font-family:inherit;color:#0f172a}
      .a1-cob-dlg::backdrop{background:rgba(15,23,42,.55)}
      .a1-cob-dlg header{padding:1rem 1.2rem .6rem;border-bottom:1px solid #e2e8f0}
      .a1-cob-dlg header h3{margin:0;font-size:1.02rem}
      .a1-cob-dlg header p{margin:.25rem 0 0;font-size:.8rem;color:#475569}
      .a1-cob-dlg .a1-cob-corpo{padding:.8rem 1.2rem;max-height:60vh;overflow:auto}
      .a1-cob-dlg table{width:100%;border-collapse:collapse;font-size:.8rem}
      .a1-cob-dlg th{text-align:left;color:#64748b;font-weight:600;padding:.35rem .3rem;border-bottom:1px solid #e2e8f0}
      .a1-cob-dlg td{padding:.45rem .3rem;border-bottom:1px solid #f1f5f9;vertical-align:middle}
      .a1-cob-dlg .a1-cob-selo{display:inline-block;border-radius:999px;padding:.1rem .5rem;font-size:.7rem;font-weight:700}
      .a1-cob-dlg a.a1-cob-pagar{background:#B8433A;color:#fff;border-radius:7px;padding:.3rem .6rem;
        font-weight:700;text-decoration:none;white-space:nowrap;font-size:.76rem}
      .a1-cob-dlg footer{display:flex;justify-content:flex-end;gap:.5rem;padding:.75rem 1.2rem;border-top:1px solid #e2e8f0}
      .a1-cob-dlg footer button,.a1-cob-dlg footer a{font:inherit;font-size:.82rem;font-weight:700;border-radius:8px;
        padding:.5rem .9rem;cursor:pointer;text-decoration:none}
      .a1-cob-dlg .a1-cob-sec{background:#fff;border:1px solid #cbd5e1;color:#0f172a}
      .a1-cob-dlg .a1-cob-pri{background:#B8433A;border:1px solid #B8433A;color:#fff}
      .a1-cob-dlg .a1-cob-alerta{font-size:.86rem;line-height:1.55;color:#334155}
    `;
    document.head.appendChild(st);
  }

  /** A fatura vencida mais antiga com link (a que libera o acesso). */
  function maisAntigaVencida(d) {
    const v = (d.faturas || []).filter(f => f.situacao === 'vencida' && linkSeguro(f.link));
    v.sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
    return v[0] || null;
  }

  function dialogo(id, html) {
    estiloAsaas();
    const velho = document.getElementById(id);
    if (velho) velho.remove();
    const dlg = document.createElement('dialog');
    dlg.id = id;
    dlg.className = 'a1-cob-dlg';
    dlg.innerHTML = html;
    dlg.addEventListener('click', ev => {
      const alvo = /** @type {HTMLElement} */ (ev.target);
      if (alvo && alvo.closest && alvo.closest('[data-cob-fechar]')) dlg.close();
    });
    dlg.addEventListener('close', () => dlg.remove());
    document.body.appendChild(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    return dlg;
  }

  /** "Minha assinatura": faturas com o link de pagamento. */
  function abrirAssinatura(d) {
    const linhas = (d.faturas || [])
      .map(f => {
        const [rot, cor, fundo] = SITUACAO[f.situacao] || SITUACAO.em_analise;
        const link = linkSeguro(f.link);
        return `<tr>
          <td>${esc(dataBr(f.vencimento))}</td>
          <td>${esc(f.avulsa ? f.descricao || 'Cobrança avulsa' : 'Mensalidade')}</td>
          <td style="text-align:right">${esc(brl(f.valor))}</td>
          <td><span class="a1-cob-selo" style="color:${cor};background:${fundo}">${esc(rot)}</span>${
            f.pago_em ? `<div style="font-size:.68rem;color:#64748b">em ${esc(dataBr(f.pago_em))}</div>` : ''
          }</td>
          <td style="text-align:right">${
            link
              ? `<a class="a1-cob-pagar" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Pagar</a>`
              : ''
          }</td></tr>`;
      })
      .join('');
    dialogo(
      'a1-cob-assinatura',
      `<header><h3>Assinatura SIIMOB</h3><p>${
        d.valor ? `Mensalidade de <b>${esc(brl(d.valor))}</b>` : 'Mensalidade'
      }${d.dia_vencimento ? `, vencimento todo dia ${esc(String(d.dia_vencimento))}` : ''}. Pague por Pix, boleto ou cartão na página da fatura.</p></header>
      <div class="a1-cob-corpo">${
        linhas
          ? `<table><thead><tr><th>Vencimento</th><th>Referente a</th><th style="text-align:right">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${linhas}</tbody></table>`
          : '<p style="font-size:.85rem;color:#475569">Nenhuma fatura ainda. A primeira aparece aqui assim que for gerada.</p>'
      }</div>
      <footer><button type="button" class="a1-cob-sec" data-cob-fechar>Fechar</button></footer>`
    );
  }

  /** Aviso do meio da tela no ALERTA: uma vez por sessão (e por dia). */
  function alertaDoMeio(d) {
    const chave = 'a1_cob_alerta_' + new Date().toISOString().slice(0, 10);
    try {
      if (sessionStorage.getItem(chave)) return;
      sessionStorage.setItem(chave, '1');
    } catch {
      /* sem armazenamento: mostra mesmo assim */
    }
    const f = maisAntigaVencida(d);
    const dias = d.dias_para_bloqueio;
    dialogo(
      'a1-cob-alerta',
      `<header><h3>${
        dias === 0
          ? 'O acesso será suspenso hoje'
          : `O acesso será suspenso em ${esc(String(dias))} dia${dias === 1 ? '' : 's'}`
      }</h3></header>
      <div class="a1-cob-corpo"><p class="a1-cob-alerta">A fatura do SIIMOB${
        f ? ` de <b>${esc(brl(f.valor))}</b>, vencida em ${esc(dataBr(f.vencimento))},` : ''
      } continua em aberto há ${esc(String(d.dias_atraso))} dias. Sem o pagamento, o acesso de toda a equipe é suspenso.
      Depois de pagar, a liberação é automática.</p></div>
      <footer><button type="button" class="a1-cob-sec" data-cob-fechar>Continuar para o sistema</button>${
        f
          ? `<a class="a1-cob-pri" href="${esc(linkSeguro(f.link))}" target="_blank" rel="noopener noreferrer" data-cob-fechar>Pagar agora</a>`
          : ''
      }</footer>`
    );
  }

  function desenharAsaas(d) {
    if (d.isento || !['aviso', 'alerta', 'bloqueado'].includes(d.situacao)) return;
    if (document.getElementById('a1-cobranca')) return;
    estilo();
    estiloAsaas();
    const f = maisAntigaVencida(d);
    const dias = d.dias_para_bloqueio;
    const faixa = document.createElement('div');
    faixa.id = 'a1-cobranca';
    faixa.className = 'a1-cob' + (d.situacao === 'aviso' ? ' a1-cob-aviso' : '');
    faixa.setAttribute('role', 'alert');
    faixa.innerHTML =
      `Fatura do SIIMOB vencida há ${esc(String(d.dias_atraso))} dia${d.dias_atraso === 1 ? '' : 's'}` +
      (typeof dias === 'number'
        ? dias > 0
          ? `: pague para evitar a suspensão do acesso em ${esc(String(dias))} dia${dias === 1 ? '' : 's'}.`
          : ': o acesso pode ser suspenso a qualquer momento.'
        : '.') +
      (f
        ? ` <a href="${esc(linkSeguro(f.link))}" target="_blank" rel="noopener noreferrer">Pagar agora</a>`
        : '') +
      `<button type="button" class="a1-cob-link" id="a1-cob-ver">Ver faturas</button>` +
      (d.carencia_ate ? `<small>Prazo combinado até ${esc(dataBr(d.carencia_ate))}.</small>` : '');
    document.body.insertBefore(faixa, document.body.firstChild);
    const ver = document.getElementById('a1-cob-ver');
    if (ver) ver.addEventListener('click', () => abrirAssinatura(d));
    if (d.situacao === 'alerta') alertaDoMeio(d);
  }

  async function verificar() {
    try {
      const u = A1.user;
      if (!u || !A1.token) return;

      // Cobrança automática primeiro: ligada no Asaas, ela manda e a manual
      // não aparece. O banco só devolve para gestor.
      if (u.role !== 'partner') {
        const d = await lerAssinatura();
        if (d) {
          ULTIMA = d;
          desenharAsaas(d);
          return;
        }
      }
      if (CONTATO.soGestor && u.role !== 'owner' && u.role !== 'admin') return;

      const res = await fetch(`${A1.rest('a1_config')}?key=eq.billing&select=value`, {
        headers: A1.headers()
      });
      if (!res.ok) return; // sem cobrança configurada: segue a vida
      const linhas = await res.json().catch(() => []);
      if (!Array.isArray(linhas) || !linhas.length) return;

      let billing = linhas[0].value;
      if (typeof billing === 'string') {
        try {
          billing = JSON.parse(billing);
        } catch {
          return;
        }
      }

      const atrasados = mesesEmAtraso(billing);
      if (atrasados.length) desenhar(atrasados);
    } catch {
      /* cobrança nunca pode derrubar a tela de quem está trabalhando */
    }
  }

  /** @type {any} */
  let ULTIMA = null;
  /** Abre "Minha assinatura" (lê de novo do banco). false = não há o que mostrar. */
  async function minhaAssinatura() {
    const d = ULTIMA || (await lerAssinatura());
    if (!d) return false;
    abrirAssinatura(d);
    return true;
  }

  /** Há assinatura automática para mostrar a quem está logado? (menu da conta) */
  async function temAssinatura() {
    if (!A1.token || !A1.user || A1.user.role === 'partner') return false;
    if (!ULTIMA) ULTIMA = await lerAssinatura();
    return !!ULTIMA && !ULTIMA.isento;
  }

  return { verificar, mesesEmAtraso, CONTATO, minhaAssinatura, temAssinatura };
})();

// Roda no carregamento das telas que incluírem este arquivo.
document.addEventListener('DOMContentLoaded', () => setTimeout(() => A1Cobranca.verificar(), 400));
