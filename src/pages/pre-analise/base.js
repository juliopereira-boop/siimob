// ─── O que toda tela da Pré-análise usa ──────────────────────────────────
// Aviso, máscara, documento e formatação.
import { a1DocsAvisoFaltando } from '../../modules/documentos/documentos.js';
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { perm } from './regras.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  fecharModal,
  toast
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  copiarDocumento: (el, ev) => copiarDocumento(ev, el.dataset.documento),
  fecharModal: el => fecharModal(el.dataset.id),
  mascaraMoeda: el => mascaraMoeda(el)
});

export function toast(msg, tipo = 'info') {
  const w = document.getElementById('toast-wrap');
  const d = document.createElement('div');
  d.className = 'toast toast-' + tipo;
  d.textContent = msg;
  w.appendChild(d);
  setTimeout(() => d.remove(), 4200);
}
export function fecharModal(id) {
  document.getElementById(id).classList.add('hidden');
}
export function soDigitos(s) {
  return String(s || '').replace(/\D/g, '');
}
const _brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
// Dinheiro é guardado em CENTAVOS, inteiro. Guardar reais em ponto flutuante é
// como se acerta a soma do subsídio com o FGTS por um centavo e depois se
// discute com o banco de quem é o erro.
export function brl(cent) {
  return _brl.format((Number(cent) || 0) / 100);
}
export function valorEmReais(cent) {
  return (Number(cent || 0) / 100).toFixed(2).replace('.', ',');
}
export function mascaraMoeda(el) {
  const digitos = String((el && el.value) || '').replace(/\D/g, '');
  el.value = digitos
    ? (Number(digitos) / 100).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    : '';
}
export function paraCentavos(v) {
  const n = Number(
    String(v == null ? '' : v)
      .replace(/\./g, '')
      .replace(',', '.')
  );
  return isNaN(n) ? null : Math.round(n * 100);
}
export function dataBR(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleDateString('pt-BR');
}
export function dataHoraBR(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d)
    ? '—'
    : d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
}
export function mascaraDoc(d) {
  d = soDigitos(d);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return d;
}

// CPF conferido de verdade, com os dois dígitos. Um CPF digitado errado só
// aparece semanas depois, quando o banco recusa o processo inteiro.
export function cpfValido(cpf) {
  cpf = soDigitos(cpf);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  for (let t = 9; t < 11; t++) {
    let s = 0;
    for (let i = 0; i < t; i++) s += parseInt(cpf[i], 10) * (t + 1 - i);
    let d = (s * 10) % 11;
    if (d === 10) d = 0;
    if (d !== parseInt(cpf[t], 10)) return false;
  }
  return true;
}

function copiarDocumento(event, documento) {
  event.preventDefault();
  event.stopPropagation();
  const valor = soDigitos(documento);
  if (!valor) return;
  const ok = () => toast('CPF copiado.', 'success');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(valor)
      .then(ok)
      .catch(() => copiarDocumentoFallback(valor, ok));
  } else copiarDocumentoFallback(valor, ok);
}
function copiarDocumentoFallback(valor, ok) {
  const campo = document.createElement('textarea');
  campo.value = valor;
  campo.setAttribute('readonly', '');
  campo.style.position = 'fixed';
  campo.style.opacity = '0';
  document.body.appendChild(campo);
  campo.select();
  try {
    document.execCommand('copy');
    ok();
  } finally {
    campo.remove();
  }
}
export const moedaBR = (/** @type {number} */ n) =>
  Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ─── Quando o banco diz não ──────────────────────────────────────────────────
//
// "Você não tem permissão para isso" manda a pessoa abrir chamado para
// descobrir o óbvio: o gestor precisa saber QUAL caixa marcar e ONDE. O rótulo
// aqui é o mesmo que o gestor lê no cadastro (src/shared/auth/permissoes.js), e a chave crua
// vem junto porque é por ela que se procura no formulário.
// Chave nova no catálogo tem de entrar AQUI junto. Quando `pa_mover` e
// `pa_iniciar_venda` se separaram de `pa_editar`, este mapa ficou para trás e a
// frase saía "falta a permissão "pa_mover" (pa_mover)" — o identificador cru
// duas vezes, e nenhuma palavra que o gestor ache no formulário. O rótulo é
// justamente a ponte entre o erro e a caixa que resolve.
const PERM_ROTULO = {
  pa_ver: 'Ver pré-análises',
  pa_criar: 'Criar pré-análise',
  pa_editar: 'Editar pré-análises',
  pa_mover: 'Mover na esteira',
  pa_iniciar_venda: 'Iniciar venda',
  analisar_credito: 'Analisar crédito e documentos'
};
export function faltaPermissao(chave, oQueFalhou) {
  const rotulo = PERM_ROTULO[chave] || chave;
  const inicio = oQueFalhou ? String(oQueFalhou).replace(/\.\s*$/, '') + ': ' : '';

  // NÃO ACUSAR A PERMISSÃO QUANDO ELA ESTÁ LÁ.
  //
  // Esta função nasceu afirmando "falta a permissão X" para todo 401/403 de
  // RLS, e mandou o dono procurar uma caixa que já estava marcada. O 401 real
  // era outra coisa: a política de INSERT aceitava, e quem recusava era a de
  // SELECT no RETURNING que o PostgREST faz por padrão. Meia hora perdida
  // conferindo cadastro por causa de uma frase confiante e errada.
  //
  // Uma mensagem de erro que aponta a causa errada é pior que "erro
  // desconhecido": a segunda faz a pessoa investigar, a primeira faz ela
  // investigar o lugar errado. Se a chave está marcada aqui, a tela diz o que
  // realmente sabe — que o banco recusou e a permissão não é o motivo.
  if (chave && perm(chave)) {
    return (
      inicio +
      `o banco recusou, e NÃO é falta da permissão "${rotulo}" — ela está marcada no seu cadastro. ` +
      'Avise o suporte com o horário exato; é regra de acesso do servidor, não configuração sua.'
    );
  }
  return (
    inicio +
    `falta a permissão "${rotulo}" (${chave}). ` +
    'Peça ao gestor em Configurações — no seu cadastro, ou no perfil de acesso vinculado a você.'
  );
}

// O PostgREST devolve o motivo em JSON. Mostrar "erro 401" para o operador não
// ajuda ninguém; mostrar a regra que barrou e a permissão que resolve, sim.
// `chave` é a permissão que a política daquela tabela exige — quem chama sabe
// qual é, e sem ela a mensagem volta a ser um beco sem saída.
export async function mensagemErro(res, padrao, chave) {
  let m = '';
  try {
    const j = await res.json();
    m = (j && (j.message || j.hint || j.details)) || '';
  } catch {}
  // Gatilho do dossiê: enviar documento é de todos, dar o veredito não.
  if (/sem_permissao_para_analisar_documento/.test(m))
    return faltaPermissao('analisar_credito', 'Aprovar ou reprovar documento');
  const falta = /documento_obrigatorio_faltando:\s*([^\n"}]*)/.exec(m);
  if (falta)
    return a1DocsAvisoFaltando(
      falta[1]
        .split(',')
        .map(x => x.trim())
        .filter(Boolean)
    );
  if (/situacao_so_muda_por_transicao/.test(m))
    return 'Situação só muda pela esteira. Arraste o cartão no quadro ou use o botão Mover no dossiê.';
  if (/redistribuir_carteira_e_do_gestor/.test(m))
    return 'Passar o processo para outro corretor é do gestor.';
  if (/corretor_de_outro_cliente/.test(m))
    return 'Esse corretor não é deste cliente. Recarregue a tela e escolha de novo.';
  // 42501 e "permission denied" chegam quando o RLS nega; o 401 relatado em
  // produção vinha daqui — a política pedia uma chave que o corretor não tinha.
  if (res.status === 401 || res.status === 403 || /row-level security|permission denied|42501/i.test(m))
    return chave ? faltaPermissao(chave, padrao) : 'Você não tem permissão para isso.';
  return m || padrao;
}

// As funções do banco levantam exceção com um código curto. O operador precisa
// da regra em português, não do identificador do PL/pgSQL.
export function traduzErro(j) {
  const m = (j && (j.message || j.error)) || '';
  const mapa = {
    nao_encontrado: 'Processo não encontrado.',
    modulo_desabilitado: 'O módulo não está liberado para este cliente.',
    sem_acesso: 'Este processo não é da sua carteira.',
    // Mover na esteira é pa_mover, chave própria desde que se separou de
    // pa_editar: quem corrige um cadastro não necessariamente empurra o
    // processo adiante. Dizer só "sem permissão" fazia o gestor procurar no
    // escuro qual caixa marcar — por isso a frase nomeia a chave certa.
    sem_permissao: faltaPermissao('pa_mover', 'Mover ou agir sobre esta pré-análise'),
    versao_desatualizada: 'Alguém alterou este processo enquanto você o tinha aberto. Recarregue a tela.',
    transicao_nao_permitida: 'A esteira do cliente não permite essa mudança a partir da situação atual.',
    papel_nao_autorizado: 'Seu papel não pode fazer essa transição.',
    documentos_pendentes: 'Esta transição exige todos os documentos aprovados.',
    sem_aprovacao_valida: 'Não há decisão de crédito aprovada e válida.',
    sem_titular: 'A pré-análise não tem titular.',
    acao_desconhecida: 'Ação desconhecida.',
    modulo_comercial_desabilitado: 'O módulo Venda não está liberado para este cliente.'
  };
  // O banco manda o nome do que falta junto da mensagem. Repetir o nome e o
  // que faz o gestor resolver em vez de recarregar a tela.
  const falta = /documento_obrigatorio_faltando:\s*([^\n"}]*)/.exec(m);
  if (falta)
    return a1DocsAvisoFaltando(
      falta[1]
        .split(',')
        .map(x => x.trim())
        .filter(Boolean)
    );
  for (const k in mapa) if (m.includes(k)) return mapa[k];
  return m || 'Não foi possível concluir a operação.';
}
