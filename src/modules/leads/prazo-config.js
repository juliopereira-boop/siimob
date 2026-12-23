// ─── Configurações › Leads › Roleta › Prazo para o primeiro contato ──────────
//
// Fica na mesma sub-tela da roleta porque é ela quem recebe o lead de volta.
// Nasce desligado; quem grava é a1_lead_prazo_salvar, que confere tudo de novo.
import { A1 } from '../../shared/api/config.js';
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import { duracao } from './prazo.js';

const MINUTOS = [10, 15, 30, 60, 120, 240, 480, 1440];
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const PADRAO = {
  ligado: false,
  minutos: 30,
  repassar: true,
  max_repasses: 3,
  horario: false,
  dias: [1, 2, 3, 4, 5],
  inicio: '08:00',
  fim: '18:00'
};
const P = {
  regra: { ...PADRAO },
  naRoleta: 0,
  sujo: false,
  existe: false,
  /** @type {(m:string, t?:string)=>void} */ toast: () => {}
};
const $ = (/** @type {string} */ id) => document.getElementById(id);

acoes({
  prazoCampo: el => {
    const i = /** @type {HTMLInputElement} */ (el);
    const k = i.dataset.k || '';
    const r = /** @type {any} */ (P.regra);
    if (k === 'dia') {
      const d = Number(i.dataset.d);
      r.dias = i.checked ? [...r.dias, d].sort() : r.dias.filter((/** @type {number} */ x) => x !== d);
    } else if (k === 'repassar') r.repassar = i.value === 'sim';
    else if (i.type === 'checkbox') r[k] = i.checked;
    else r[k] = k === 'minutos' || k === 'max_repasses' ? Number(i.value) : i.value;
    P.sujo = true;
    const foco = i.id;
    desenhar();
    $(foco)?.focus();
  },
  prazoSalvar: () => salvar()
});

/** Chamado ao abrir a roleta. naRoleta = quantos corretores ativos participam. */
export async function prazoAbrir(
  /** @type {number} */ naRoleta,
  /** @type {(m:string, t?:string)=>void} */ toast
) {
  P.naRoleta = naRoleta;
  P.toast = toast;
  // Com edição em aberto, salvar a roleta não pode jogar fora o que foi digitado aqui.
  if (P.sujo && P.existe) return desenhar();
  const linhas = await fetch(
    `${A1.rest('a1_lead_prazo')}?select=ligado,minutos,repassar,max_repasses,dias,inicio,fim`,
    { headers: A1.headers() }
  )
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null);
  P.existe = Array.isArray(linhas);
  const l = P.existe && linhas[0];
  P.regra = l
    ? {
        ligado: !!l.ligado,
        minutos: Number(l.minutos) || PADRAO.minutos,
        repassar: l.repassar !== false,
        max_repasses: Number(l.max_repasses) || PADRAO.max_repasses,
        horario: !!l.inicio,
        dias: Array.isArray(l.dias) ? l.dias : PADRAO.dias,
        inicio: String(l.inicio || PADRAO.inicio).slice(0, 5),
        fim: String(l.fim || PADRAO.fim).slice(0, 5)
      }
    : { ...PADRAO };
  P.sujo = false;
  desenhar();
}

function frase() {
  const r = P.regra;
  if (!r.ligado) return 'Desligado: o lead fica com o corretor que recebeu, sem cobrança de prazo.';
  const fim = !r.repassar
    ? 'aparece como vencido para você e para o corretor, e continua com ele.'
    : `passa para o próximo da roleta, até ${r.max_repasses} ${r.max_repasses === 1 ? 'vez' : 'vezes'}. Depois disso fica com o último e aparece como vencido para você.`;
  return `Lead sem contato em ${duracao(r.minutos)}${r.horario ? ' de atendimento' : ''} ${fim}`;
}

function desenhar() {
  const corpo = $('prazo-corpo');
  if (!corpo) return;
  if (!P.existe) {
    corpo.innerHTML = '';
    return;
  }
  const r = P.regra;
  const opcoes = MINUTOS.includes(r.minutos) ? MINUTOS : [...MINUTOS, r.minutos].sort((a, b) => a - b);
  const radio = (/** @type {boolean} */ v, /** @type {string} */ rot) =>
    `<label><input type="radio" name="prazo-repassar" id="prazo-rep-${v ? 'sim' : 'nao'}" value="${v ? 'sim' : 'nao'}" ${r.repassar === v ? 'checked' : ''} data-acao-change="prazoCampo" data-k="repassar"> ${rot}</label>`;
  corpo.innerHTML = `
    <div class="card roleta-card prazo-card">
      <h4>Prazo para o primeiro contato</h4>
      <label class="prazo-liga"><input type="checkbox" id="prazo-ligado" ${r.ligado ? 'checked' : ''} data-acao-change="prazoCampo" data-k="ligado"> Cobrar prazo dos corretores</label>
      ${
        r.ligado
          ? `<div class="prazo-campos">
        <div class="fg"><label for="prazo-min">Prazo</label><select id="prazo-min" data-acao-change="prazoCampo" data-k="minutos">${opcoes
          .map(
            m => `<option value="${esc(m)}" ${m === r.minutos ? 'selected' : ''}>${esc(duracao(m))}</option>`
          )
          .join('')}</select></div>
        <fieldset><legend>Quando vencer</legend>
          ${radio(true, 'Passar para o próximo da roleta')}
          ${radio(false, 'Só avisar')}
        </fieldset>
        ${
          r.repassar
            ? `<div class="fg"><label for="prazo-max">Passar no máximo</label><select id="prazo-max" data-acao-change="prazoCampo" data-k="max_repasses">${Array.from(
                { length: 15 },
                (_, i) => i + 1
              )
                .map(
                  n =>
                    `<option value="${n}" ${n === r.max_repasses ? 'selected' : ''}>${n} ${n === 1 ? 'vez' : 'vezes'}</option>`
                )
                .join('')}</select></div>`
            : ''
        }
        <label><input type="checkbox" id="prazo-horario" ${r.horario ? 'checked' : ''} data-acao-change="prazoCampo" data-k="horario"> Contar só no horário de atendimento</label>
        ${
          r.horario
            ? `<div class="prazo-horario">
            <div class="prazo-dias" role="group" aria-label="Dias de atendimento">${DIAS.map(
              (d, i) =>
                `<label><input type="checkbox" id="prazo-dia-${i + 1}" ${r.dias.includes(i + 1) ? 'checked' : ''} data-acao-change="prazoCampo" data-k="dia" data-d="${i + 1}"> ${d}</label>`
            ).join('')}</div>
            <div class="prazo-horas"><label for="prazo-ini">Das</label><input type="time" id="prazo-ini" value="${esc(r.inicio)}" data-acao-change="prazoCampo" data-k="inicio">
              <label for="prazo-fim">às</label><input type="time" id="prazo-fim" value="${esc(r.fim)}" data-acao-change="prazoCampo" data-k="fim"></div>
          </div>`
            : ''
        }
      </div>`
          : ''
      }
      <p class="prazo-frase">${esc(frase())}</p>
      ${
        r.ligado && r.repassar && P.naRoleta < 2
          ? '<p class="prazo-alerta">Com menos de dois corretores ativos na roleta não há para quem passar o lead.</p>'
          : ''
      }
      ${
        r.ligado
          ? `<p class="roleta-vazia">Para o relógio: mensagem enviada pela Central, WhatsApp aberto ou interação registrada em Leads,
        contato registrado na Central, ou o corretor mover o lead de etapa. Vale para os próximos leads: os que já estão com
        um corretor não mudam. Lead entregue a um corretor escolhido por você nunca troca de dono, só mostra que venceu.</p>`
          : ''
      }
      <div class="roleta-rodape">
        <button type="button" class="btn btn-primary" data-acao="prazoSalvar" ${P.sujo ? '' : 'disabled'}>Salvar prazo</button>
        <span id="prazo-msg" role="status"></span>
      </div>
    </div>`;
}

async function salvar() {
  const r = P.regra;
  const msg = $('prazo-msg');
  const erro = (/** @type {string} */ t) => {
    if (msg) msg.textContent = t;
  };
  const min = (/** @type {string} */ h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  if (r.horario && !r.dias.length) return erro('Marque pelo menos um dia de atendimento.');
  if (r.horario && !(min(r.fim) - min(r.inicio) >= 60))
    return erro('O horário de atendimento precisa ter pelo menos uma hora.');
  erro('Salvando…');
  try {
    const res = await fetch(A1.rpc('a1_lead_prazo_salvar'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        p_ligado: r.ligado,
        p_minutos: r.minutos,
        p_repassar: r.repassar,
        p_max_repasses: r.max_repasses,
        p_dias: r.horario ? r.dias : null,
        p_inicio: r.horario ? r.inicio : null,
        p_fim: r.horario ? r.fim : null,
        p_fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || null
      })
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(
        /horario_invalido/.test(t)
          ? 'Confira os dias e o horário de atendimento.'
          : /prazo_invalido/.test(t)
            ? 'Escolha um prazo entre 5 minutos e 2 dias.'
            : /sem_permissao/.test(t)
              ? 'Só o gestor define o prazo.'
              : /modulo_desabilitado/.test(t)
                ? 'A Central de atendimento não está liberada para esta empresa.'
                : 'Não foi possível salvar agora.'
      );
    }
    P.sujo = false;
    P.toast(r.ligado ? 'Prazo salvo. Vale para os próximos leads.' : 'Prazo desligado.', 'success');
    desenhar();
  } catch (e) {
    erro(/** @type {Error} */ (e).message);
  }
}
