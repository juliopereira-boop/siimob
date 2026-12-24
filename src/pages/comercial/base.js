// ─── O que toda tela da Venda usa ────────────────────────────────────────
// Aviso, máscara, documento e formatação.
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';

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
function fecharModal(id) {
  document.getElementById(id).classList.add('hidden');
}
export function soDigitos(s) {
  return String(s || '').replace(/\D/g, '');
}
const _brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function brl(cent) {
  return _brl.format((Number(cent) || 0) / 100);
}
export function paraCentavos(v) {
  const n = Number(
    String(v == null ? '' : v)
      .replace(/\./g, '')
      .replace(',', '.')
  );
  return isNaN(n) ? null : Math.round(n * 100);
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

// ══════════ OS TRÊS CAMPOS DE VÍNCULO ══════════
//
// Empresa correspondente, usuário correspondente e analista. É a mesma pergunta
// em todo módulo (menos Lead): de quem é este processo. Guardamos o **id**,
// nunca o nome. O Repasse liga parceiro ao processo por `broker_name` /
// `manager_name` — texto — e foi assim que três analistas da S T passaram a
// enxergar zero processos quando a regra "só o seu" entrou: bastou a grafia
// divergir. Id não tem grafia.
//
// De onde vem cada lista:
//
//   empresa_id        →  a1_corr_empresas          (cadastro "Empresa correspondente")
//   correspondente_id →  a1_partners type=cca      (o usuário do correspondente)
//   analista_id       →  a1_partners type=analista
//
// A empresa NÃO sai de a1_partners, e isso é deliberado: `a1_partners.empresa_id`
// tem chave estrangeira para `a1_corr_empresas`, e é essa empresa que
// `a1_co_visivel(corretor_id, empresa_id)` compara com `a1_empresa_ator()` para
// decidir se o correspondente enxerga o negócio. Apontar este campo para outra
// tabela deixaria o correspondente sem ver a carteira da própria empresa — e
// sem nada falhar na tela, que é o pior jeito de errar.
export function selVinculo(id, lista, selecionado, desabilitado) {
  return `<select id="${id}"${desabilitado ? ' disabled' : ''}>
    <option value="">— não definido —</option>
    ${lista.map(x => `<option value="${esc(x.id)}"${x.id === selecionado ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}
  </select>`;
}
// uuid não aceita string vazia. Sem isto, "— não definido —" vira '' e o banco
// responde 22P02 "invalid input syntax for type uuid" — erro que não diz nada
// para quem só queria tirar o analista do processo.
export function idOuNulo(id) {
  const el = document.getElementById(id);
  return (el && el.value) || null;
}

// O rodapé do dossiê não move e não cria mais nada — e as duas funções que
// faziam isso saíram junto com os controles que as chamavam. moverSituacao()
// lia um #dos-mover removido de propósito (duas portas para a mesma ação
// deixavam mover o negócio fora do contexto visual da esteira) e criarRepasse()
// lia um #btn-repasse que deixou de existir quando a criação do Repasse passou
// a ser consequência do selo VENDIDO, dentro da mesma transação da esteira.
// Ambas ficaram lendo null: função morta que estoura é pior que função ausente.
// Quem move o negócio é o arrastar do quadro (moverCartao → transicionar), e é
// a própria a1_co_transicionar que devolve o repasse_case_id quando cria.

export async function mensagemErro(res, padrao) {
  try {
    const j = await res.json();
    const m = j && (j.message || j.hint || j.details);
    if (res.status === 401 || res.status === 403 || /row-level security/i.test(m || ''))
      return 'Você não tem permissão para isso.';
    if (/situacao_so_muda_por_transicao/.test(m || ''))
      return 'A situação só muda pela esteira, não por edição direta.';
    if (/snapshot_da_aprovacao/.test(m || ''))
      return 'A fotografia do crédito aprovado não pode ser reescrita.';
    if (/vinculo_de_repasse/.test(m || '')) return 'O vínculo com o Repasse é criado pela ação, não à mão.';
    if (/sem_permissao_para_marcar_contrato_assinado/.test(m || ''))
      return 'Você não tem permissão para marcar contrato como assinado.';
    if (/redistribuir_carteira_e_do_gestor/.test(m || ''))
      return (
        'Trocar a empresa correspondente ou o corretor do negócio é do gestor — ' +
        'é isso que decide quem enxerga o negócio. Peça a um gestor, ou a permissão "Gerente".'
      );
    // A coluna que falta é o caso mais mudo de todos: o PostgREST recusa, a tela
    // diz "não foi possível" e ninguém descobre que é SQL que não foi rodado.
    const _col = /(?:Could not find the '|column a1_comerciais\.)([a-z_]+)'?/.exec(m || '');
    if (_col && /PGRST204|does not exist|schema cache/i.test(m))
      return (
        `O banco ainda não tem a coluna "${_col[1]}" em a1_comerciais. Rode o SQL do módulo ` +
        'Venda (pasta sql/) antes de usar esta tela — sem a coluna nada aqui salva.'
      );
    return m || padrao;
  } catch {
    return padrao;
  }
}

// O banco recusa com um código curto — quem lê é uma pessoa, e ela precisa
// saber O QUE FAZER. "Não foi possível" manda abrir chamado para descobrir o
// óbvio; por isso cada mensagem aqui termina no lugar onde se resolve.
export function traduzErro(j) {
  const m = (j && (j.message || j.error)) || '';
  const mapa = {
    nao_encontrado: 'Negócio não encontrado. Recarregue a tela — ele pode ter sido movido ou excluído.',
    modulo_desabilitado:
      'O módulo Venda não está liberado para este cliente. Quem libera é o suporte do SIIMOB.',
    venda_avulsa_desligada:
      'A criação avulsa de venda está desligada em Configurações › Configurações Gerais.',
    esteira_sem_situacao_inicial:
      'A esteira da Venda não tem situação inicial cadastrada. Configure o workflow antes.',
    modulo_comercial_desabilitado:
      'O módulo Venda não está liberado para este cliente. Quem libera é o suporte do SIIMOB.',
    empreendimento_fora_do_cliente: 'Esse empreendimento não é deste cliente.',
    pessoa_fora_do_cliente: 'Esse corretor não é deste cliente. Recarregue a tela.',
    cpf_invalido: 'Confira o CPF ou CNPJ: faltam números.',
    titular_sem_nome: 'Informe o nome do cliente.',
    sem_acesso: 'Este negócio não é da sua carteira.',
    sem_permissao:
      'Você não tem a permissão "Mover na esteira" da Venda. Peça ao gestor ' +
      'em Configurações › cadastro da pessoa, ou no perfil de acesso vinculado a você.',
    versao_desatualizada:
      'Alguém alterou este negócio enquanto você o tinha aberto. A tela foi recarregada ' +
      'com a situação atual; confira e tente de novo.',
    transicao_nao_permitida:
      'A esteira deste cliente não liga essas duas situações. Um gestor desenha o ' +
      'caminho em Configurações › Workflow da Venda.',
    papel_nao_autorizado:
      'Esta transição está reservada a outros papéis na esteira. Um gestor ajusta quem ' +
      'pode fazê-la em Configurações › Workflow da Venda.',
    contrato_nao_assinado:
      'Esta transição exige contrato assinado. Registre o contrato na aba Contrato e ' +
      'peça a quem tem a permissão que o marque como assinado.',
    sem_titular:
      'Sem titular: o cartão de Repasse exige o nome do cliente. Confira os ' +
      'participantes na aba Origem.',
    repasse_sem_etapa:
      'O cliente não tem etapa cadastrada no workflow de Repasse. Crie a primeira etapa ' +
      'em Configurações › Editor de Workflow.',
    modulo_repasse_desabilitado:
      'O módulo Repasse não está liberado para este cliente, então o cartão não pode nascer.',
    acao_desconhecida: 'Ação desconhecida.'
  };
  for (const k in mapa) if (m.includes(k)) return mapa[k];
  if (/row-level security/i.test(m))
    return 'O banco recusou a alteração: você não tem acesso a este negócio.';
  return m || 'Não foi possível concluir a operação.';
}
