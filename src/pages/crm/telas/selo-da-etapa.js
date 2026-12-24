// ─── Leads › Janela da etapa com selo ────────────────────────────────────
// Agendar visita ou dizer o motivo da perda ao mover o lead.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { toast } from '../base.js';
import { G } from '../estado.js';
import { cadAtivos, loadCad } from './cadastros.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  seloCancelar: () => fecharSelo(null),
  seloConfirmar: () => seloConfirmar(),
  visitaFim: () => (FIM_AUTO = null),
  visitaHorario: () => visitaHorario()
});

// ─── O popup da etapa com selo ───────────────────────────────────────────────
/** @type {{resolver:(v:any)=>void, confirmar:()=>Promise<any>}|null} */
let SELO_PEDIDO = null;
export function pedirNoSelo({ titulo, sub, corpo, botao, confirmar }) {
  // Um pedido de cada vez: um segundo arrasto com o popup aberto cancela o primeiro.
  if (SELO_PEDIDO) fecharSelo(null);
  return new Promise(resolver => {
    SELO_PEDIDO = { resolver, confirmar };
    document.getElementById('ms-title').textContent = titulo;
    document.getElementById('ms-sub').textContent = sub || '';
    document.getElementById('ms-body').innerHTML = corpo;
    document.getElementById('ms-erro').textContent = '';
    const ok = /** @type {HTMLButtonElement} */ (document.getElementById('ms-ok'));
    ok.textContent = botao;
    ok.disabled = false;
    document.getElementById('modal-selo').classList.remove('hidden');
    const primeiro = /** @type {HTMLElement|null} */ (
      document.querySelector('#ms-body input, #ms-body select, #ms-body textarea')
    );
    if (primeiro) primeiro.focus();
  });
}
function fecharSelo(valor) {
  const p = SELO_PEDIDO;
  SELO_PEDIDO = null;
  document.getElementById('modal-selo').classList.add('hidden');
  if (p) p.resolver(valor);
}
async function seloConfirmar() {
  const p = SELO_PEDIDO;
  if (!p) return;
  const ok = /** @type {HTMLButtonElement} */ (document.getElementById('ms-ok'));
  const erro = document.getElementById('ms-erro');
  erro.textContent = '';
  ok.disabled = true;
  try {
    const r = await p.confirmar();
    if (SELO_PEDIDO !== p) return;
    if (!r || r.erro) {
      erro.textContent = (r && r.erro) || 'Não foi possível concluir.';
      return;
    }
    fecharSelo(r);
  } finally {
    ok.disabled = false;
  }
}
const valSelo = id => {
  const el = /** @type {HTMLInputElement|null} */ (document.getElementById(id));
  return el ? el.value.trim() : '';
};

// Visita: data, horário, local e observação. Vai para a agenda do corretor e da
// imobiliária do lead pela função do banco, que confere se quem agenda enxerga
// o lead e registra no histórico.
//
// O tipo (Configurações › Leads › Tipos de visita) só aparece quando há lista. A
// função do banco não tem campo para ele: vai escrito na observação, que é o que
// a agenda mostra, e a duração do tipo sugere o horário de fim.
let FIM_AUTO = null;
function visitaHorario() {
  const tipo = cadAtivos('tipos_visita').find(t => t.name === valSelo('mv-tipo'));
  const minutos = parseInt(tipo && tipo.duracao, 10);
  const ini = valSelo('mv-ini');
  const fim = /** @type {HTMLInputElement} */ (document.getElementById('mv-fim'));
  // O fim que a pessoa digitou não é trocado; só o que a própria tela sugeriu.
  if (!minutos || !ini || (fim.value && fim.value !== FIM_AUTO)) return;
  const [h, m] = ini.split(':').map(Number);
  const t = h * 60 + m + minutos;
  if (t >= 24 * 60) return;
  FIM_AUTO = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  fim.value = FIM_AUTO;
}
// Onde a visita aparece, dito para quem lê: cada um vê a sua em Minha agenda. A
// tela Geral, que o texto antigo citava, o corretor nem tem.
function paraOndeVai(l) {
  const onde = '<b>Minha agenda</b>, no ícone de calendário do alto da tela';
  const quem = [l.broker_name, l.real_estate_name].filter(Boolean);
  if (!quem.length)
    return `O lead não tem corretor nem imobiliária: a visita vai para a sua agenda. Veja em ${onde}.`;
  return `Vai para a agenda de <b>${quem.map(esc).join('</b> e de <b>')}</b>. Aparece em ${onde}.`;
}
export function pedirVisita(l, st) {
  const tipos = cadAtivos('tipos_visita');
  FIM_AUTO = null;
  return pedirNoSelo({
    titulo: 'Agendar visita',
    sub: `${l.client_name || 'Lead'} · etapa "${st.name}"`,
    botao: 'Agendar e mover',
    corpo: `${
      tipos.length
        ? `<div class="fgrid" style="margin-bottom:.75rem"><div class="fg full"><label>Tipo de visita</label><select id="mv-tipo" data-acao-change="visitaHorario"><option value="">— selecione —</option>${tipos
            .map(t => `<option value="${esc(t.name)}">${esc(t.name)}</option>`)
            .join('')}</select></div></div>`
        : ''
    }<div class="fgrid" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)">
        <div class="fg"><label>Data *</label><input id="mv-data" type="date" value="${esc(hojeISO())}"></div>
        <div class="fg"><label>Início</label><input id="mv-ini" type="time" data-acao-change="visitaHorario"></div>
        <div class="fg"><label>Fim</label><input id="mv-fim" type="time" data-acao-change="visitaFim"></div>
      </div>
      <div class="fgrid" style="margin-top:.75rem">
        <div class="fg full"><label>Local</label><input id="mv-local" value="${esc(l.development || '')}" placeholder="Stand, decorado, endereço do imóvel…"></div>
        <div class="fg full"><label>Observação</label><textarea id="mv-obs" rows="3" placeholder="Quem vai, o que levar, o que o cliente quer ver…"></textarea></div>
      </div>
      <div style="font-size:.74rem;color:var(--t3);margin-top:.75rem;line-height:1.5">
        ${paraOndeVai(l)}</div>`,
    confirmar: async () => {
      const data = valSelo('mv-data');
      const ini = valSelo('mv-ini');
      const fim = valSelo('mv-fim');
      if (!data) return { erro: 'Informe a data da visita.' };
      if (fim && !ini) return { erro: 'Informe o horário de início.' };
      if (ini && fim && fim < ini) return { erro: 'O fim está antes do início.' };
      const tipo = valSelo('mv-tipo');
      const obs = [tipo && `Tipo de visita: ${tipo}`, valSelo('mv-obs')].filter(Boolean).join('\n');
      const res = await fetch(A1.rpc('a1_crm_agendar_visita'), {
        method: 'POST',
        headers: A1.headers(),
        body: JSON.stringify({
          p_lead: l.id,
          p_data: data,
          p_hora_inicio: ini || null,
          p_hora_fim: fim || null,
          p_local: valSelo('mv-local') || null,
          p_observacao: obs || null
        })
      }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!res || !res.ok) {
        const m = (j && j.message) || '';
        return {
          erro: /sem_acesso|nao_encontrado/.test(m)
            ? 'Você não tem acesso a este lead.'
            : /modulo_desabilitado/.test(m)
              ? 'O módulo Leads está desligado para este cliente.'
              : 'Não foi possível agendar a visita. Tente de novo.'
        };
      }
      if (j && j.ok === false)
        return {
          erro:
            {
              visita_sem_data: 'Informe a data da visita.',
              visita_hora_invertida: 'O fim está antes do início.'
            }[j.erro] || 'Não foi possível agendar a visita.'
        };
      const atual = G.visitas[l.id];
      if (data >= hojeISO() && (!atual || data < String(atual.data)))
        G.visitas[l.id] = { lead_id: l.id, data, hora_inicio: ini || null };
      toast('Visita agendada e enviada para a agenda', 'success');
      return { ok: true };
    }
  });
}

// Perdido: o motivo, do catálogo de Motivos de perda (Configurações), e uma
// observação. Fica no lead (payload.perda) e no histórico.
export async function pedirMotivoPerda(l, st) {
  const motivos = (await loadCad('motivos_perda').catch(() => [])).filter(
    m => m && m.name && m.active !== false
  );
  return pedirNoSelo({
    titulo: 'Motivo da perda',
    sub: `${l.client_name || 'Lead'} · etapa "${st.name}"`,
    botao: 'Registrar e mover',
    corpo: `<div class="fgrid">
        ${
          motivos.length
            ? `<div class="fg full"><label>Motivo *</label><select id="mp-motivo"><option value="">Escolha…</option>${motivos
                .map(m => `<option>${esc(m.name)}</option>`)
                .join('')}<option value="Outro">Outro</option></select></div>`
            : ''
        }
        <div class="fg full"><label>${motivos.length ? 'Observação' : 'Motivo *'}</label>
          <textarea id="mp-obs" rows="3" placeholder="O que aconteceu?"></textarea></div>
      </div>
      ${motivos.length ? '' : '<div style="font-size:.72rem;color:var(--t3);margin-top:.6rem">O catálogo de motivos fica em Configurações › Leads › Motivos de perda.</div>'}`,
    confirmar: async () => {
      const motivo = valSelo('mp-motivo');
      const obs = valSelo('mp-obs');
      if (motivos.length && !motivo) return { erro: 'Escolha o motivo da perda.' };
      if (motivo === 'Outro' && !obs) return { erro: 'Conte em observação qual foi o motivo.' };
      if (!motivos.length && !obs) return { erro: 'Conte qual foi o motivo da perda.' };
      return {
        motivo: motivo || null,
        obs: obs || null,
        em: new Date().toISOString(),
        por: G.user.name || null
      };
    }
  });
}
