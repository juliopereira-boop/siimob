// ─── Configurações › Repasse › Link do comprador ─────────────────────────
// /configuracoes/repasse/link-do-comprador
//
// O gestor escreve as fases que o comprador lê e diz a que fase pertence cada
// etapa. O nome interno da etapa nunca chega ao comprador: "Pendentes doc
// conformidade" não diz nada a ele, e "Reprovado" diz demais.
import { CONTATO, FASES_INICIAIS, lerConfig } from '../../../../modules/link-comprador/config.js';
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { showToast } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lcCampo: el => {
    L.c[el.dataset.k] =
      el.type === 'checkbox' ? el.checked : el.dataset.k === 'dias' ? Number(el.value) : el.value;
    if (el.dataset.k === 'ligado') avisar('');
  },
  lcFase: el => {
    L.c.fases[Number(el.dataset.i)][el.dataset.k] = el.value;
    if (el.dataset.k === 'nome') desenharEtapas();
  },
  lcFaseNova: () => {
    L.c.fases.push({ id: 'f' + Date.now().toString(36), nome: '', texto: '' });
    desenharFases();
    document.getElementById(`lc-nome-${L.c.fases.length - 1}`).focus();
  },
  lcFaseTirar: el => tirarFase(Number(el.dataset.i)),
  lcFaseMover: el => moverFase(Number(el.dataset.i), Number(el.dataset.para)),
  lcEtapa: el => {
    if (el.value) L.c.etapas[el.dataset.id] = el.value;
    else delete L.c.etapas[el.dataset.id];
    resumirEtapas();
  },
  lcSalvar: () => salvar()
});

const DIAS = [30, 60, 90, 120, 180, 365];
const L = { c: null, etapas: [] };
const alvo = () => document.getElementById('lc-corpo');

// Só um ponto de partida, para o gestor não abrir trinta etapas em branco. Nada
// é gravado antes de ele salvar. A ordem importa: o que deu errado vem primeiro,
// senão "Crédito reprovado" cairia na fase do banco.
const PALPITES = [
  [/reprov|distrat|cancel|inconform|desist|não é|nao e /i, CONTATO],
  [/conclu|finaliz|registrad|entregue/i, 'concluido'],
  [/registro|cart[óo]rio|itbi|prenot|matr[íi]cula/i, 'registro'],
  [/contrato|assinatura|assinado/i, 'contrato'],
  [/conformidade|avalia|engenharia|cr[ée]dito|banco|caixa|an[áa]lise/i, 'banco'],
  [/document|entrevista|in[íi]cio|cadastro|pend/i, 'documentos']
];
const palpite = nome => (PALPITES.find(([re]) => re.test(nome)) || [])[1];

export async function linkCompradorAbrir() {
  alvo().innerHTML = '<div class="lc-nada">Carregando...</div>';
  const [c, etapas] = await Promise.all([
    lerConfig(),
    fetch(
      `${A1.rest('a1_stages')}?module_key=eq.repasse&select=id,name,group_key,position&order=position.asc`,
      { headers: A1.headers() }
    )
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
  ]);
  // Sem a leitura não há o que editar: salvar por cima apagaria o que está valendo.
  if (!c || !Array.isArray(etapas)) {
    alvo().innerHTML = '<div class="lc-nada">Não foi possível carregar agora. Abra a tela de novo.</div>';
    return;
  }
  L.c = c;
  L.etapas = etapas;
  L.sugerido = false;
  if (!c.existe) {
    c.fases = FASES_INICIAIS.map(f => ({ ...f }));
    etapas.forEach(e => {
      const p = palpite(e.name || '');
      if (p) c.etapas[e.id] = p;
    });
    L.sugerido = etapas.length > 0;
  }
  desenhar();
}

function desenhar() {
  const c = L.c;
  const dias = DIAS.includes(c.dias) ? DIAS : [...DIAS, c.dias].sort((a, b) => a - b);
  alvo().innerHTML = `
    <div class="panel lc-painel">
      <label class="lc-liga"><input type="checkbox" id="lc-ligado" data-k="ligado" data-acao-change="lcCampo" ${c.ligado ? 'checked' : ''}>
        <span><b>Permitir gerar o link do comprador</b>
        <small>Quem edita processos ganha a aba "Link do comprador" dentro de cada processo. Desligar fecha na hora todos os links já enviados.</small></span></label>
      <div class="lc-linha">
        <div class="lc-campo"><label for="lc-dias">Validade do link</label>
          <select id="lc-dias" data-k="dias" data-acao-change="lcCampo">${dias.map(d => `<option value="${d}" ${d === c.dias ? 'selected' : ''}>${d} dias</option>`).join('')}</select></div>
        <div class="lc-campo"><label for="lc-zap">WhatsApp para o comprador tirar dúvidas</label>
          <input id="lc-zap" type="tel" maxlength="20" placeholder="(98) 99999-0000" value="${esc(c.whatsapp)}" data-k="whatsapp" data-acao-input="lcCampo"></div>
      </div>
    </div>
    <div class="panel lc-painel">
      <h3>Fases que o comprador vê</h3>
      <p class="lc-ajuda">Escreva para quem está comprando a casa. Estas fases aparecem na página, na ordem abaixo.</p>
      <div id="lc-fases"></div>
      <button type="button" class="btn btn-ghost btn-sm" data-acao="lcFaseNova">+ Nova fase</button>
    </div>
    <div class="panel lc-painel">
      <h3>Em que fase está cada etapa</h3>
      <p class="lc-ajuda">O nome da etapa é só seu: o comprador lê a fase. Em "Não muda", ele continua vendo a última fase por onde passou. Em "Pedir contato", ele vê só o aviso para falar com a sua equipe.</p>
      ${L.sugerido ? '<p class="lc-sugestao">Preenchemos pelos nomes das etapas. Confira uma por uma antes de salvar.</p>' : ''}
      <div id="lc-etapas"></div>
      <p class="lc-resumo" id="lc-resumo"></p>
    </div>
    <div class="lc-rodape"><button type="button" class="btn btn-primary" id="lc-salvar" data-acao="lcSalvar">Salvar</button>
      <span id="lc-aviso" role="alert"></span></div>`;
  desenharFases();
  desenharEtapas();
}

function desenharFases() {
  const n = L.c.fases.length;
  document.getElementById('lc-fases').innerHTML = L.c.fases
    .map(
      (f, i) => `<div class="lc-fase">
      <span class="lc-num" aria-hidden="true">${i + 1}</span>
      <div class="lc-fase-campos">
        <input id="lc-nome-${i}" maxlength="40" aria-label="Nome da fase ${i + 1}" placeholder="Nome da fase" value="${esc(f.nome)}" data-i="${i}" data-k="nome" data-acao-input="lcFase">
        <textarea id="lc-texto-${i}" rows="2" maxlength="300" aria-label="Texto da fase ${i + 1}" placeholder="O que está acontecendo nesta fase" data-i="${i}" data-k="texto" data-acao-input="lcFase">${esc(f.texto)}</textarea>
      </div>
      <div class="lc-fase-acoes">
        <button type="button" class="btn btn-ghost btn-sm" data-acao="lcFaseMover" data-i="${i}" data-para="${i - 1}" ${i ? '' : 'disabled'} aria-label="Subir a fase ${i + 1}">↑</button>
        <button type="button" class="btn btn-ghost btn-sm" data-acao="lcFaseMover" data-i="${i}" data-para="${i + 1}" ${i < n - 1 ? '' : 'disabled'} aria-label="Descer a fase ${i + 1}">↓</button>
        <button type="button" class="btn btn-ghost btn-sm" data-acao="lcFaseTirar" data-i="${i}" aria-label="Remover a fase ${i + 1}">Remover</button>
      </div></div>`
    )
    .join('');
}

function desenharEtapas() {
  const c = L.c;
  const op = (v, t, atual) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(t)}</option>`;
  document.getElementById('lc-etapas').innerHTML = L.etapas.length
    ? L.etapas
        .map(e => {
          const atual = faseDaEtapa(e.id);
          return `<div class="lc-etapa"><label for="lc-e-${esc(e.id)}">${esc(e.name)}</label>
          <select id="lc-e-${esc(e.id)}" data-id="${esc(e.id)}" data-acao-change="lcEtapa">
            ${op('', 'Não muda', atual)}${c.fases
              .filter(f => f.nome.trim())
              .map(f => op(f.id, f.nome, atual))
              .join('')}${op(CONTATO, 'Pedir contato', atual)}
          </select></div>`;
        })
        .join('')
    : '<div class="lc-nada">Nenhuma etapa de Repasse. Crie as etapas no Editor de Workflow.</div>';
  resumirEtapas();
}

const faseDaEtapa = id => {
  const v = L.c.etapas[id];
  return v === CONTATO || L.c.fases.some(f => f.id === v) ? v : '';
};
function resumirEtapas() {
  const sem = L.etapas.filter(e => !faseDaEtapa(e.id)).length;
  document.getElementById('lc-resumo').textContent = !L.etapas.length
    ? ''
    : sem
      ? `${sem} de ${L.etapas.length} etapas em "Não muda".`
      : 'Todas as etapas têm fase.';
}

function tirarFase(i) {
  const f = L.c.fases[i];
  const usadas = L.etapas.filter(e => L.c.etapas[e.id] === f.id).length;
  if (
    usadas &&
    !confirm(
      `${usadas === 1 ? 'Uma etapa usa' : usadas + ' etapas usam'} a fase "${f.nome}". Elas passam para "Não muda". Remover?`
    )
  )
    return;
  L.c.fases.splice(i, 1);
  desenharFases();
  desenharEtapas();
}
function moverFase(i, para) {
  const [f] = L.c.fases.splice(i, 1);
  L.c.fases.splice(para, 0, f);
  desenharFases();
  desenharEtapas();
  document.getElementById(`lc-nome-${para}`).focus();
}

const avisar = m => (document.getElementById('lc-aviso').textContent = m);

function pendencia() {
  const c = L.c;
  if (c.fases.some(f => !f.nome.trim())) return 'Dê um nome a cada fase, ou remova a que está em branco.';
  if (c.fases.some(f => !f.texto.trim())) return 'Escreva o texto de cada fase: é o que o comprador lê.';
  const zap = c.whatsapp.replace(/\D/g, '');
  if (zap && (zap.length < 10 || zap.length > 13)) return 'Confira o WhatsApp: falta o DDD ou algum número.';
  // Desligado pode ficar pela metade. Ligado sem fase nenhuma mandaria ao
  // comprador uma página vazia.
  if (c.ligado && !L.etapas.some(e => c.fases.some(f => f.id === c.etapas[e.id])))
    return 'Para ligar, escolha a fase de pelo menos uma etapa.';
  return '';
}

async function salvar() {
  const falta = pendencia();
  avisar(falta);
  if (falta) return;
  const c = L.c;
  const b = document.getElementById('lc-salvar');
  b.disabled = true;
  // Vai só o que ainda existe: etapa excluída e fase removida não ficam para trás.
  const etapas = Object.fromEntries(L.etapas.map(e => [e.id, faseDaEtapa(e.id)]).filter(([, fase]) => fase));
  const valor = {
    ligado: c.ligado,
    dias: c.dias,
    whatsapp: c.whatsapp.replace(/\D/g, ''),
    fases: c.fases.map(f => ({ id: f.id, nome: f.nome.trim(), texto: f.texto.trim() })),
    etapas
  };
  const res = await fetch(A1.rest('a1_config'), {
    method: 'POST',
    headers: A1.upsertHeaders(),
    body: JSON.stringify({ tenant_id: G.user.tenant_id, key: 'link_comprador', value: JSON.stringify(valor) })
  }).catch(() => null);
  b.disabled = false;
  if (res && res.ok) {
    document.querySelector('.lc-sugestao')?.remove();
    showToast('Link do comprador salvo');
  } else
    avisar(
      res && (res.status === 401 || res.status === 403)
        ? 'Só o gestor muda esta configuração.'
        : 'Não foi possível salvar. Nada mudou.'
    );
}
