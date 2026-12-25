// @ts-check
// ─── /acompanhar: o comprador vê o próprio processo ──────────────────────────
//
// Não existe sessão aqui. O segredo do link vem depois do #, que o navegador não
// manda a servidor nenhum, e fica na barra de propósito: a pessoa salva a página
// e volta amanhã. Sozinho ele não abre nada, porque o banco pede os 4 últimos
// números do CPF (a1_comprador_ver) e trava depois de muitos erros.
import { A1_KEY, A1_URL } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { esc } from '../../shared/utils/texto.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const campo = () => /** @type {HTMLInputElement} */ ($('ac-cpf'));
const token = location.hash.slice(1);

/** @type {Record<string, [string, string]>} */
const PAROU = {
  invalido: ['Este link não vale mais', 'Peça um novo para quem cuida do seu processo.'],
  vencido: ['Este link venceu', 'Peça um novo para quem cuida do seu processo.'],
  travado: [
    'Este link foi travado',
    'O CPF foi digitado errado muitas vezes. Peça um novo link para quem cuida do seu processo.'
  ],
  encerrado: [
    'Este acompanhamento terminou',
    'Se ainda precisar de ajuda, fale com quem cuida do seu processo.'
  ],
  indisponivel: [
    'Página indisponível no momento',
    'Fale com quem cuida do seu processo para saber do andamento.'
  ],
  rede: ['Não conseguimos abrir agora', 'Confira a sua internet e abra o link de novo.']
};

async function rpc(/** @type {string} */ fn, /** @type {object} */ corpo) {
  try {
    const r = await fetch(`${A1_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: A1_KEY, Authorization: `Bearer ${A1_KEY}` },
      body: JSON.stringify(corpo)
    });
    return (r.ok && (await r.json())) || { error: 'rede' };
  } catch {
    return { error: 'rede' };
  }
}

const mostrar = (/** @type {string} */ qual) =>
  ['carregando', 'entrar', 'processo', 'recado'].forEach(e => ($(`ac-${e}`).hidden = e !== qual));
function parar(/** @type {string} */ motivo) {
  const [titulo, texto] = PAROU[motivo] || PAROU.invalido;
  $('ac-recado-titulo').textContent = titulo;
  $('ac-recado-texto').textContent = texto;
  mostrar('recado');
}
function erro(/** @type {string} */ m) {
  $('ac-erro').textContent = m;
  $('ac-erro').hidden = !m;
  if (m) campo().focus();
}
const dia = (/** @type {any} */ iso) => {
  const d = new Date(iso);
  return iso && !isNaN(+d) ? d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }) : '';
};

acoes({
  acAbrir: async (_el, ev) => {
    ev.preventDefault();
    const b = /** @type {HTMLButtonElement} */ ($('ac-btn'));
    const final = campo().value.replace(/\D/g, '');
    if (b.disabled) return;
    if (final.length !== 4) return erro('Digite os 4 números, sem ponto nem traço.');
    erro('');
    b.disabled = true;
    b.textContent = 'Abrindo';
    const d = await rpc('a1_comprador_ver', { p_token: token, p_final: final });
    b.disabled = false;
    b.textContent = 'Ver meu processo';
    if (d.ok) return desenhar(d);
    if (d.error === 'cpf') return erro('Estes números não conferem com o CPF do processo.');
    if (d.error === 'espere') return erro('Muitas tentativas. Espere 15 minutos e tente de novo.');
    // Queda de rede não pode tirar a pessoa do formulário.
    if (d.error === 'rede')
      return erro('Não conseguimos abrir agora. Confira a sua internet e tente de novo.');
    parar(d.error);
  }
});

function desenhar(/** @type {any} */ d) {
  const fases = Array.isArray(d.fases) ? d.fases : [];
  const pendentes = Array.isArray(d.pendentes) ? d.pendentes : [];
  const atual = Number.isInteger(d.atual) ? d.atual : -1;
  const i = d.imovel || {};
  const imovel = [i.empreendimento, i.bloco && `bloco ${i.bloco}`, i.unidade && `unidade ${i.unidade}`]
    .filter(Boolean)
    .join(', ');
  const zap = String(d.whatsapp || '').replace(/\D/g, '');
  const para = zap.length >= 10 ? (zap.length <= 11 ? '55' + zap : zap) : '';
  const oi = encodeURIComponent('Olá! Estou acompanhando o meu processo pelo link e tenho uma dúvida.');
  const desde = dia(d.desde);

  // Sem fase, a linha inteira apagada pareceria "nada começou". Vai um aviso.
  const andamento = d.contato
    ? `<div class="ac-aviso"><h2>Fale com a nossa equipe</h2><p>Precisamos conversar com você sobre o seu processo.</p></div>`
    : atual < 0
      ? `<div class="ac-aviso"><h2>Seu processo está em andamento</h2><p>Assim que ele avançar, a fase aparece aqui.</p></div>`
      : `<ol class="ac-fases">${fases
          .map((/** @type {string} */ f, /** @type {number} */ n) => {
            const estado = n < atual ? 'feita' : n === atual ? 'atual' : 'depois';
            const rotulo = { feita: 'Concluída: ', atual: 'Agora: ', depois: 'Ainda não começou: ' }[estado];
            return `<li class="${estado}" ${n === atual ? 'aria-current="step"' : ''}><h2><span class="ac-so-leitor">${rotulo}</span>${esc(f)}</h2>${
              n === atual
                ? `<p>${esc(d.texto || '')}</p>${desde ? `<p class="ac-desde">Desde ${esc(desde)}</p>` : ''}`
                : ''
            }</li>`;
          })
          .join('')}</ol>`;

  $('ac-processo').innerHTML = `
    <h1 class="ac-ola" tabindex="-1">Olá${d.nome ? ', ' + esc(d.nome) : ''}</h1>
    ${imovel ? `<p class="ac-imovel">${esc(imovel)}</p>` : ''}
    ${
      pendentes.length
        ? `<div class="ac-falta"><h2>${pendentes.length === 1 ? 'Falta entregar' : `Faltam ${pendentes.length} itens`}</h2>
      <ul>${pendentes.map((/** @type {string} */ p) => `<li>${esc(p)}</li>`).join('')}</ul></div>`
        : ''
    }
    ${d.recado ? `<div class="ac-bilhete"><h2>Recado da equipe</h2><p>${esc(d.recado)}</p></div>` : ''}
    ${andamento}
    ${para ? `<a class="en-btn ac-zap" href="https://wa.me/${esc(para)}?text=${oi}" target="_blank" rel="noopener noreferrer">Falar no WhatsApp</a>` : ''}`;
  mostrar('processo');
  /** @type {HTMLElement} */ ($('ac-processo').querySelector('h1')).focus();
}

(async () => {
  if (!token) return parar('invalido');
  const d = await rpc('a1_comprador_link', { p_token: token });
  if (!d.ok) return parar(d.error);
  $('ac-empresa').textContent = d.empresa || '';
  if (d.empresa) document.title = `Seu processo | ${d.empresa}`;
  mostrar('entrar');
  campo().focus();
})();
// Outro link aberto na mesma aba só troca o que vem depois do #, e o navegador
// não recarrega a página por isso.
addEventListener('hashchange', () => location.reload());
