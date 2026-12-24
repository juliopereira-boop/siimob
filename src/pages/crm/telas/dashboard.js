// ─── Leads › Dashboard ───────────────────────────────────────────────────
// /crm/dashboard
import { duracao } from '../../../modules/leads/prazo.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { fmtBRL } from '../base.js';
import { G } from '../estado.js';
import { ehEtapaGanho, ehEtapaPerdido, pipeLabel, pipeStages, stageMap } from '../funis.js';
import { estaVisivel, taskState } from './quadro.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  dashPeriodo: el => dashPeriodo(Number(el.dataset.d))
});

// ─── Dashboard ───────────────────────────────────────────────────────────────
//
// O QUE ESTE PAINEL RESPONDE
// Um funil de leads só tem três perguntas de verdade, e o painel antigo não
// respondia nenhuma: (1) estou recebendo lead? (2) estou ATENDENDO o que
// recebo? (3) o que entra vira negócio, e em quanto tempo?
//
// Quantidade sozinha engana. "120 leads" é ótimo e é péssimo, e a diferença
// está em quantos ninguém tocou, quantos passaram do prazo de contato e quanto
// tempo o funil leva para fechar. É isso que está aqui.
//
// O RECORTE É POR SAFRA DE ENTRADA, e o seletor diz qual. Misturar lead de
// ontem com lead de um ano atrás numa taxa de conversão dá um número que sobe
// sozinho conforme o cliente envelhece.

// prazo: resumo por período; lido: quais já foram pedidos desde a última mudança.
export const DASH = { dias: 30, prazo: {}, lido: {} };
function dashPeriodo(d) {
  DASH.dias = Number(d) || 0;
  renderDash();
}

// Sem primeiro contato registrado e sem tarefa marcada, ninguém pegou o lead.
// É o KPI mais importante da tela: lead sem dono é dinheiro parado na porta.
function leadSemToque(l) {
  const p = l.payload || {};
  return !p.task && !p.primeiro_contato && !l.broker_name;
}
function horasDesde(iso) {
  const t = iso ? new Date(iso).getTime() : NaN;
  return isNaN(t) ? null : (Date.now() - t) / 36e5;
}

// Quanto cada corretor demora para falar com o lead que recebeu. Os números vêm
// prontos do banco (só para o gestor) e valem para as entregas do período.
async function lerResumoPrazo() {
  const dias = DASH.dias;
  if (!G.temCentral || G.user.role === 'partner' || DASH.lido[dias]) return;
  DASH.lido[dias] = true;
  const r = await fetch(A1.rpc('a1_lead_prazo_resumo'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({ p_dias: dias })
  })
    .then(x => (x.ok ? x.json() : null))
    .catch(() => null);
  if (!r || !r.geral) return;
  DASH.prazo[dias] = r;
  if (DASH.dias === dias && estaVisivel('tab-dash')) renderDash();
}
function secaoPrazo() {
  const r = DASH.prazo[DASH.dias];
  if (!r) return '';
  const g = r.geral;
  const fechados = d => d.recebidos - d.esperando;
  const parte = d => (fechados(d) ? `${Math.round((d.no_prazo / fechados(d)) * 100)}%` : '—');
  const tempo = d => (d.mediana_min == null ? '—' : duracao(d.mediana_min));
  const vazio = r.ligado
    ? 'Nenhum lead entregue a corretor no período.'
    : 'Defina o prazo em Configurações › Leads › Roleta de distribuição para medir quanto cada corretor demora.';
  return `<section class="sb-card dash-prazo" style="margin-top:.8rem">
      <div class="sb-card-cab"><div><div class="sb-card-tit">Primeiro contato dos corretores</div>
        <div class="sb-card-sub">${
          g.recebidos ? `${parte(g)} no prazo. Metade dos contatos sai em até ${esc(tempo(g))}.` : esc(vazio)
        }</div></div></div>
      ${
        g.recebidos
          ? `<div class="sb-card-corpo" style="overflow-x:auto"><table class="dash-prazo-tab">
        <thead><tr><th>Corretor</th><th>Recebeu</th><th>No prazo</th><th>Atrasou</th><th title="O prazo venceu e o lead foi para outro corretor">Perdeu</th><th title="O prazo venceu e ninguém falou com o lead">Sem contato</th><th>Esperando</th><th title="Metade dos contatos sai em até este tempo">Demora</th></tr></thead>
        <tbody>${r.corretores
          .map(
            d =>
              `<tr><td>${esc(d.nome || 'Corretor removido')}</td><td>${esc(d.recebidos)}</td><td>${esc(d.no_prazo)} (${parte(d)})</td><td>${esc(d.atrasados)}</td><td>${esc(d.repassados)}</td><td>${esc(d.parados)}</td><td>${esc(d.esperando)}</td><td>${esc(tempo(d))}</td></tr>`
          )
          .join('')}</tbody></table></div>`
          : ''
      }
    </section>`;
}

export function renderDash() {
  const el = document.getElementById('tab-dash');
  lerResumoPrazo();
  const sm = stageMap();
  const todos = G.leads.filter(l => !(l.payload && l.payload.archived));
  const corte = DASH.dias ? Date.now() - DASH.dias * 864e5 : 0;
  const safra = DASH.dias ? todos.filter(l => new Date(l.created_at).getTime() >= corte) : todos;

  // Ganho e perdido pelo selo da etapa; sem selo no funil, pelo nome, como antes.
  const fim = l => {
    const st = sm[l.stage_id];
    return !!st && (!!st.is_final || ehEtapaGanho(st) || ehEtapaPerdido(st));
  };
  const isGanho = l => ehEtapaGanho(sm[l.stage_id]);
  const isPerd = l => ehEtapaPerdido(sm[l.stage_id]);

  const abertos = todos.filter(l => !fim(l));
  const ganhos = safra.filter(isGanho);
  const perdidos = safra.filter(isPerd);
  const decididos = ganhos.length + perdidos.length;

  const vgv = ganhos.reduce((a, l) => a + (Number(l.contract_value) || 0), 0);
  const valorAberto = abertos.reduce((a, l) => a + (Number(l.contract_value) || 0), 0);
  const ticket = ganhos.length ? vgv / ganhos.length : null;

  // Conversão sobre quem JÁ FOI DECIDIDO, não sobre todo mundo. Dividir pelos
  // leads totais conta como "perda" quem ainda está em negociação, e faz a taxa
  // parecer pior quanto mais leads novos entram — exatamente ao contrário.
  const conv = decididos ? ganhos.length / decididos : null;

  const semToque = abertos.filter(leadSemToque);
  const parados = abertos.filter(l => {
    const h = horasDesde(l.stage_entered_at || l.created_at);
    return h != null && h > 7 * 24;
  });
  const tarefaAtrasada = abertos.filter(l => {
    const t = taskState(l);
    return t && t.over;
  });

  // Ciclo: da entrada até cair numa etapa final. Só quem fechou tem ciclo.
  const ciclos = ganhos
    .map(l => {
      const a = new Date(l.created_at).getTime();
      const b = new Date(l.updated_at || l.stage_entered_at || l.created_at).getTime();
      return isNaN(a) || isNaN(b) || b < a ? null : (b - a) / 864e5;
    })
    .filter(v => v != null)
    .sort((x, y) => x - y);
  const cicloMed = ciclos.length ? ciclos[Math.floor(ciclos.length / 2)] : null;

  // Entrada por semana, das últimas 8 — a resposta à pergunta "estou recebendo".
  const semanas = [];
  for (let k = 7; k >= 0; k--) {
    const de = Date.now() - (k + 1) * 7 * 864e5;
    const ate = Date.now() - k * 7 * 864e5;
    semanas.push({
      n: todos.filter(l => {
        const t = new Date(l.created_at).getTime();
        return t >= de && t < ate;
      }).length,
      rot: new Date(ate).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    });
  }
  const topoSem = Math.max(1, ...semanas.map(x => x.n));

  const dia = n => (n == null ? '—' : n < 1 ? '<1d' : Math.round(n) + 'd');
  const pct = v => (v == null ? '—' : Math.round(v * 100) + '%');

  const kpi = (rot, val, sub, tom, tit) => `
    <div class="sb-kpi${String(val).length > 8 ? ' longo' : ''}" data-tom="${tom || 'marca'}"${tit ? ` title="${esc(tit)}"` : ''}>
      <div class="sb-kpi-valor">${esc(String(val))}</div>
      <div class="sb-kpi-rot">${esc(rot)}</div>
      <div class="sb-kpi-sub">${esc(sub)}</div></div>`;

  // ── Funil, do topo ao fim, com a perda de cada degrau ──
  const sts = pipeStages(G.pipe).filter(x => (!x.is_final && !ehEtapaPerdido(x)) || ehEtapaGanho(x));
  const degraus = sts.map(st => ({
    nome: st.name,
    cor: st.color || '#0E8C7F',
    n: safra.filter(l => leadPassouPor(l, st, sm)).length
  }));
  const topoFun = Math.max(1, ...degraus.map(d => d.n));

  const rank = {};
  safra.forEach(l => {
    const b = l.broker_name || 'Sem corretor';
    rank[b] = rank[b] || { total: 0, ganho: 0, vgv: 0, sem: 0 };
    rank[b].total++;
    if (isGanho(l)) {
      rank[b].ganho++;
      rank[b].vgv += Number(l.contract_value) || 0;
    }
    if (leadSemToque(l) && !fim(l)) rank[b].sem++;
  });
  const ranking = Object.entries(rank)
    .sort((a, b) => b[1].vgv - a[1].vgv || b[1].ganho - a[1].ganho)
    .slice(0, 8);

  const porOrigem = {};
  safra.forEach(l => {
    const o = l.partner_name || 'Sem origem';
    porOrigem[o] = porOrigem[o] || { n: 0, ganho: 0 };
    porOrigem[o].n++;
    if (isGanho(l)) porOrigem[o].ganho++;
  });
  const origens = Object.entries(porOrigem)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 8);
  const topoOri = Math.max(1, ...origens.map(([, d]) => d.n));

  // O motivo que se escolhe ao mover para Perdido (payload.perda). Quem foi
  // perdido antes de existir a pergunta aparece como "Sem motivo registrado".
  const porMotivo = {};
  perdidos.forEach(l => {
    const p = (l.payload && l.payload.perda) || {};
    const m = p.motivo || (p.obs ? 'Outro' : 'Sem motivo registrado');
    porMotivo[m] = (porMotivo[m] || 0) + 1;
  });
  const motivos = Object.entries(porMotivo).sort((a, b) => b[1] - a[1]);

  el.innerHTML = `
    <div style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin-bottom:.9rem">
      <span style="font-size:.7rem;font-weight:700;color:var(--t3)">SAFRA DE ENTRADA</span>
      ${[
        [7, '7 dias'],
        [30, '30 dias'],
        [90, '90 dias'],
        [0, 'Tudo']
      ]
        .map(
          ([d, r]) =>
            `<button class="sb-btn sb-btn-p${DASH.dias === d ? ' sb-btn-forte' : ''}"
           data-acao="dashPeriodo" data-d="${esc(d)}">${r}</button>`
        )
        .join('')}
      <span style="margin-left:auto;font-size:.7rem;color:var(--t3)">${safra.length} lead(s) na safra · ${abertos.length} em aberto agora</span>
    </div>

    <div class="sb-kpis">
      ${kpi(
        'Sem ninguém atendendo',
        semToque.length,
        semToque.length ? 'de ' + abertos.length + ' em aberto' : 'todo lead tem dono',
        semToque.length ? 'atraso' : 'marca',
        'Lead em aberto sem corretor, sem tarefa marcada e sem primeiro contato registrado. É o número que custa dinheiro: lead parado na porta.'
      )}
      ${kpi(
        'Tarefa atrasada',
        tarefaAtrasada.length,
        tarefaAtrasada.length ? 'follow-up vencido' : 'nenhum follow-up vencido',
        tarefaAtrasada.length ? 'atento' : 'marca',
        'Leads com tarefa marcada cuja data já passou.'
      )}
      ${kpi(
        'Parados há mais de 7 dias',
        parados.length,
        'sem mudar de etapa',
        parados.length ? 'atento' : 'neutro',
        'Contado pelo relógio da etapa atual — quem não anda, não avança nem sai.'
      )}
      ${kpi(
        'Conversão',
        pct(conv),
        decididos ? ganhos.length + ' de ' + decididos + ' decididos' : 'ninguém decidido ainda',
        'info',
        'Ganhos ÷ (ganhos + perdidos) da safra. Quem ainda negocia fica FORA da conta: contá-lo como perda faria a taxa cair só por entrar lead novo.'
      )}
      ${kpi(
        'Ciclo até o ganho',
        dia(cicloMed),
        ciclos.length ? 'mediana de ' + ciclos.length : 'sem ganho na safra',
        'info',
        'Mediana de dias entre a entrada do lead e o fechamento. A mediana, e não a média: um negócio de um ano puxa a média e não representa ninguém.'
      )}
      ${kpi('VGV ganho', fmtBRL(vgv), ganhos.length + ' negócio(s)', 'marca')}
      ${kpi(
        'Ticket médio',
        ticket == null ? '—' : fmtBRL(ticket),
        ganhos.length ? 'n = ' + ganhos.length : 'sem base',
        'marca',
        'Com poucos negócios no período o ticket balança demais para virar sinal de gestão — por isso o n vai junto.'
      )}
      ${kpi(
        'Em negociação',
        fmtBRL(valorAberto),
        abertos.length + ' lead(s)',
        'neutro',
        'Soma dos valores dos leads que ainda correm. É promessa, não previsão: não há probabilidade por etapa cadastrada.'
      )}
    </div>

    <div class="sb-grade sb-grade-2">
      <section class="sb-card">
        <div class="sb-card-cab"><div><div class="sb-card-tit">Funil — ${esc(pipeLabel(G.pipe))}</div>
          <div class="sb-card-sub">Quantos chegaram a cada degrau, e quanto se perde entre eles</div></div></div>
        <div class="sb-card-corpo">
          ${
            degraus.length
              ? degraus
                  .map((d, i) => {
                    const ant = i ? degraus[i - 1].n : null;
                    const queda = ant && ant > d.n ? Math.round((1 - d.n / ant) * 100) : 0;
                    return `<div style="padding:.5rem 0;border-bottom:1px solid var(--border)">
              <div style="display:flex;align-items:baseline;gap:.5rem;margin-bottom:.3rem">
                <span style="font-size:.78rem;font-weight:600">${esc(d.nome)}</span>
                <span style="margin-left:auto;font-family:var(--sb-mono);font-size:.76rem"><b>${d.n}</b></span>
                ${
                  queda
                    ? `<span style="font-size:.67rem;color:var(--red);min-width:3.2em;text-align:right">−${queda}%</span>`
                    : `<span style="min-width:3.2em"></span>`
                }
              </div>
              <div style="height:8px;border-radius:99px;background:var(--bg);overflow:hidden">
                <div style="height:100%;width:${Math.round((d.n / topoFun) * 100)}%;background:${esc(d.cor)};border-radius:99px"></div></div>
            </div>`;
                  })
                  .join('')
              : '<div class="sb-vazio"><p>Nenhuma etapa configurada neste funil.</p></div>'
          }
        </div>
      </section>

      <section class="sb-card">
        <div class="sb-card-cab"><div><div class="sb-card-tit">Entrada por semana</div>
          <div class="sb-card-sub">Últimas 8 semanas — a pergunta é se o topo do funil está enchendo</div></div></div>
        <div class="sb-card-corpo">
          <div style="display:flex;align-items:flex-end;gap:.4rem;height:150px">
            ${semanas
              .map(
                w => `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:.3rem;height:100%"
                 title="${esc(w.n + ' lead(s) na semana que terminou em ' + w.rot)}">
                 <span style="font-family:var(--sb-mono);font-size:.68rem;color:var(--t3)">${w.n || ''}</span>
                 <div style="width:100%;border-radius:5px 5px 0 0;background:var(--sb-mar);
                             height:${Math.max(2, Math.round((w.n / topoSem) * 100))}%"></div>
                 <span style="font-size:.6rem;color:var(--t3)">${esc(w.rot)}</span></div>`
              )
              .join('')}
          </div>
        </div>
      </section>
    </div>

    <div class="sb-grade sb-grade-2">
      <section class="sb-card">
        <div class="sb-card-cab"><div><div class="sb-card-tit">Corretores</div>
          <div class="sb-card-sub">Por VGV ganho. A coluna "parados" é a que cobra</div></div></div>
        <div class="sb-card-corpo justo">
          ${
            ranking.length
              ? `<table class="sb-tabela"><thead><tr>
              <th>Corretor</th><th style="text-align:right">Leads</th><th style="text-align:right">Ganhos</th>
              <th style="text-align:right">VGV</th><th style="text-align:right">Parados</th></tr></thead><tbody>
              ${ranking
                .map(
                  ([b, d]) => `<tr>
                <td class="forte">${esc(b)}</td>
                <td style="text-align:right">${d.total}</td>
                <td style="text-align:right">${d.ganho}</td>
                <td style="text-align:right;white-space:nowrap">${fmtBRL(d.vgv)}</td>
                <td style="text-align:right;${d.sem ? 'color:var(--red);font-weight:700' : ''}">${d.sem || '—'}</td>
              </tr>`
                )
                .join('')}</tbody></table>`
              : '<div class="sb-vazio"><p>Nenhum lead com corretor na safra.</p></div>'
          }
        </div>
      </section>

      <section class="sb-card">
        <div class="sb-card-cab"><div><div class="sb-card-tit">Origens</div>
          <div class="sb-card-sub">Volume e o que cada canal converte</div></div></div>
        <div class="sb-card-corpo">
          ${
            origens.length
              ? origens
                  .map(([o, d]) => {
                    const c = d.n ? Math.round((d.ganho / d.n) * 100) : 0;
                    return `<div style="padding:.45rem 0;border-bottom:1px solid var(--border)">
              <div style="display:flex;align-items:baseline;gap:.5rem;font-size:.78rem">
                <span>${esc(o)}</span>
                <span style="margin-left:auto;font-family:var(--sb-mono);font-size:.74rem"><b>${d.n}</b></span>
                <span style="font-size:.67rem;color:var(--t3);min-width:5.5em;text-align:right">${d.ganho} ganho(s) · ${c}%</span>
              </div>
              <div style="height:6px;border-radius:99px;background:var(--bg);margin-top:.3rem;overflow:hidden">
                <div style="height:100%;width:${Math.round((d.n / topoOri) * 100)}%;background:var(--sb-ardosia);border-radius:99px"></div></div>
            </div>`;
                  })
                  .join('')
              : '<div class="sb-vazio"><p>Nenhuma origem cadastrada nos leads da safra.</p></div>'
          }
        </div>
      </section>
    </div>

    <section class="sb-card" id="dash-motivos" style="margin-top:.8rem">
      <div class="sb-card-cab"><div><div class="sb-card-tit">Motivos de perda</div>
        <div class="sb-card-sub">${perdidos.length} lead(s) perdido(s) na safra</div></div></div>
      <div class="sb-card-corpo">
        ${
          motivos.length
            ? motivos
                .map(
                  ([m, n]) => `<div style="padding:.45rem 0;border-bottom:1px solid var(--border)">
              <div style="display:flex;align-items:baseline;gap:.5rem;font-size:.78rem">
                <span>${esc(m)}</span>
                <span style="margin-left:auto;font-family:var(--sb-mono);font-size:.74rem"><b>${n}</b></span>
                <span style="font-size:.67rem;color:var(--t3);min-width:3em;text-align:right">${Math.round((n / perdidos.length) * 100)}%</span>
              </div></div>`
                )
                .join('')
            : '<div class="sb-vazio"><p>Nenhum lead perdido na safra.</p></div>'
        }
      </div>
    </section>

    ${secaoPrazo()}

    <div class="sb-card" style="margin-top:.8rem">
      <div class="sb-card-cab"><div><div class="sb-card-tit">Ainda não calculado</div></div></div>
      <div class="sb-card-corpo">
        <div class="sb-kpis" style="margin-top:0">
          ${[
            ['Custo por lead e retorno por canal', 'falta lançar o gasto de cada canal por período'],
            ...(DASH.prazo[DASH.dias]
              ? []
              : [
                  [
                    'Tempo até o primeiro contato',
                    'aparece quando a cobrança de prazo do primeiro contato está ligada'
                  ]
                ])
          ]
            .map(
              ([t, p]) => `<div class="sb-kpi" data-tom="neutro" title="${esc(p)}">
               <div class="sb-kpi-valor">—</div><div class="sb-kpi-rot">${esc(t)}</div>
               <div class="sb-kpi-sub">${esc(p)}</div></div>`
            )
            .join('')}
        </div>
      </div>
    </div>`;
}

export function isGanhoNome(n) {
  return /ganho|ativo|assinad|convertid/i.test(n || '');
}
// Um lead "passou por" uma etapa se está nela ou numa posterior. Contar só quem
// está PARADO em cada etapa desenha um funil que não é funil — quem já avançou
// sumiria dos degraus de trás e o gráfico alargaria no meio.
function leadPassouPor(l, st, sm) {
  const atual = sm[l.stage_id];
  if (!atual) return false;
  return (atual.position ?? 0) >= (st.position ?? 0);
}
