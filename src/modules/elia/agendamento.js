// ─── ELIA › A etapa "Criar agendamento" ──────────────────────────────────
//
// A função da ELIA lê o texto desta etapa como JSON: {"title", "start", "end"} e,
// se não for para criar o link do Meet, "meet": false. A tela pedia que o gestor
// escrevesse isso à mão. Agora ele preenche título, início e fim, e o que se grava
// continua sendo o mesmo texto: nada muda na função nem nos fluxos já salvos.
//
// O texto também pode ser só {{resposta}}: a etapa anterior (IA) escolhe o horário
// na conversa e devolve o evento pronto.
import { esc } from '../../shared/utils/texto.js';

const RESPOSTA = '{{resposta}}';

// O que a etapa de IA precisa ouvir para devolver um evento que a função aceita.
const INSTRUCAO =
  'Veja na conversa o dia e a hora combinados com o cliente. Responda somente com este texto, sem comentários e sem crases, trocando a data e a hora: {"title":"Visita de {{nome}}","start":"2026-01-31T15:00:00-03:00","end":"2026-01-31T16:00:00-03:00"}';

/**
 * Em que formato o texto salvo está.
 * 'fixo': dá para mostrar em campos; 'resposta': o horário vem da etapa anterior;
 * 'texto': outra coisa que alguém escreveu à mão, e que continua sendo mostrada
 * como texto, porque trocá-la por campos em branco apagaria o que funciona.
 * @returns {{modo: 'fixo'|'resposta'|'texto', evento: Record<string, any>}}
 */
export function lerAgendamento(/** @type {string} */ texto) {
  const t = String(texto || '').trim();
  if (!t) return { modo: 'fixo', evento: {} };
  if (t === RESPOSTA) return { modo: 'resposta', evento: {} };
  let evento;
  try {
    evento = JSON.parse(t);
  } catch {
    return { modo: 'texto', evento: {} };
  }
  const data = (/** @type {any} */ v) => v === undefined || (typeof v === 'string' && !isNaN(Date.parse(v)));
  const serve =
    evento &&
    typeof evento === 'object' &&
    !Array.isArray(evento) &&
    (evento.title === undefined || typeof evento.title === 'string') &&
    data(evento.start) &&
    data(evento.end);
  return serve ? { modo: 'fixo', evento } : { modo: 'texto', evento: {} };
}

/** O texto da etapa depois de mudar um campo. Vazio tira o campo do evento. */
export function gravarAgendamento(
  /** @type {string} */ texto,
  /** @type {string} */ campo,
  /** @type {string|boolean} */ valor
) {
  // As outras chaves de quem escreveu à mão ficam como estavam.
  const evento = { ...lerAgendamento(texto).evento };
  if (campo === 'meet') {
    if (valor) delete evento.meet;
    else evento.meet = false;
  } else if (!valor) delete evento[campo];
  else evento[campo] = campo === 'title' ? valor : new Date(String(valor)).toISOString();
  return Object.keys(evento).length ? JSON.stringify(evento) : '';
}

/** O texto com que a etapa fica ao escolher de onde vem o horário. */
export function textoDoModo(/** @type {string} */ modo) {
  return modo === 'resposta' ? RESPOSTA : '';
}

// ISO → o valor que o campo de data e hora entende, no horário de quem olha.
function paraCampo(/** @type {string|undefined} */ iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const n = (/** @type {number} */ x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}T${n(d.getHours())}:${n(d.getMinutes())}`;
}

export function camposDoAgendamento(/** @type {string} */ texto) {
  const { modo, evento } = lerAgendamento(texto);
  const opcoes = [
    ['fixo', 'Data e hora definidas aqui'],
    ['resposta', 'Horário combinado na conversa'],
    ...(modo === 'texto' ? [['texto', 'Texto escrito à mão']] : [])
  ];
  const escolha = `<label class="elia-wide">Horário do compromisso<select data-acao-input="eliaCampo" data-acao-change="eliaMudou" data-agenda-modo>${opcoes
    .map(([v, r]) => `<option value="${v}"${v === modo ? ' selected' : ''}>${esc(r)}</option>`)
    .join('')}</select></label>`;
  if (modo === 'texto')
    return `${escolha}<label class="elia-wide">Texto do agendamento<textarea data-acao-input="eliaCampo" data-node-field="text" rows="3">${esc(texto)}</textarea></label>`;
  if (modo === 'resposta')
    return `${escolha}<div class="elia-wide elia-ajuda"><p>A etapa anterior escolhe o horário. Ela precisa ser <b>Responder com OpenAI</b>, com esta instrução no campo Texto ou instrução:</p>
      <textarea readonly rows="4" aria-label="Instrução para a etapa anterior" data-agenda-instrucao>${esc(INSTRUCAO)}</textarea></div>`;
  return `${escolha}
    <label class="elia-wide">Título do compromisso<input data-acao-input="eliaCampo" data-agenda="title" maxlength="100" placeholder="Ex.: Plantão no stand com {{nome}}" value="${esc(evento.title || '')}"></label>
    <label>Início<input type="datetime-local" data-acao-input="eliaCampo" data-agenda="start" value="${esc(paraCampo(evento.start))}"></label>
    <label>Fim<input type="datetime-local" data-acao-input="eliaCampo" data-agenda="end" value="${esc(paraCampo(evento.end))}"></label>
    <label class="elia-wide"><input type="checkbox" data-acao-input="eliaCampo" data-agenda="meet"${evento.meet === false ? '' : ' checked'}> Criar link do Google Meet</label>
    <p class="elia-wide elia-ajuda">O horário precisa estar no futuro quando a conversa chegar aqui, com até 8 horas de duração. Escreva {{nome}} no título para usar o nome do cliente.</p>`;
}
