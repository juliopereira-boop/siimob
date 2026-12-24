// ─── Editor de Workflow › Os módulos ─────────────────────────────────────
// /workflow/<módulo>: o que este quadro sabe editar, e como cada um grava.
import { A1 } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { criarRota } from '../../shared/ui/rota.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { toast } from './base.js';
import { load } from './dados.js';
import { MODULE, definirModule, stages } from './estado.js';
import { closeEditPanel } from './telas/etapa.js';
import { fecharTransicao } from './telas/transicao.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  changeModule
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  changeModule: async el => {
    const m = el.dataset.mod ?? el.value;
    await changeModule(m);
    if (MODULE === m) ROTA.ir(enderecoDoModulo(m));
  }
});

// ─── Os módulos que este quadro sabe editar ──────────────────────────────────
//
// POR QUE EXISTE UM ADAPTADOR AQUI
// Repasse e Registro guardam etapas em a1_stages e ligações em a1_stage_edges.
// Pré-análise e Venda guardam a MESMA ideia com outros nomes: situações em
// a1_pa_situacoes / a1_co_situacoes e transições em a1_pa_transicoes /
// a1_co_transicoes, com nome em "nome" e não em "name", ordem em "ordem" e não
// em "position".
//
// A primeira versão do editor deles foi uma tabela separada, em Configurações.
// Ficaram dois editores para a mesma coisa, e o gestor tinha de aprender dois.
// O quadro é o desenho que ele já conhece; o que muda é de onde vêm as linhas.
//
// Cada adaptador traduz nos dois sentidos, e o resto do arquivo — arrastar,
// desenhar seta, conectar — não sabe de que módulo se trata.
// Na ordem do processo, a mesma da barra e a mesma das abas de tipo de
// documento: Pré-análise → Venda → Repasse, e o Registro ao fim.
export const WF_MODULES = [
  // Leads faltava aqui, e por isso o modulo licenciado nao aparecia no editor:
  // o cliente ligava Leads e nao tinha como desenhar a esteira dele. Usa o
  // mesmo motor do Repasse e do Registro (`stages`), porque as tres moram em
  // a1_stages separadas por module_key — Leads nao precisa de selo de
  // automacao, so de inicio e fim, que e exatamente o que esse motor oferece.
  { key: 'crm', label: 'Leads', icone: '🎯', drv: 'stages' },
  { key: 'PRE_ANALISE', label: 'Pré-análise', icone: '🔎', drv: 'pa' },
  { key: 'COMERCIAL', label: 'Venda', icone: '🤝', drv: 'co' },
  { key: 'repasse', label: 'Repasse', icone: '🏦', drv: 'stages' },
  { key: 'registro', label: 'Registro', icone: '📁', drv: 'stages' }
];

// Classificação da situação, por módulo. É um ENUM de escolha única no banco —
// e por isso aqui é um seletor, e não as três caixinhas de marcar do Repasse.
// Marcar "inicial" e "aprovado" ao mesmo tempo é um estado que não existe.
export const WF_FLAGS = {
  pa: [
    ['', '—'],
    ['INICIAL', 'Inicial'],
    ['APROVADO', 'Aprovado'],
    ['REPROVADO', 'Reprovado'],
    ['PENDENTE', 'Pendência'],
    ['VENCIDO', 'Vencido'],
    ['CANCELADO', 'Cancelado'],
    ['ENCERRADO', 'Encerrado']
  ],
  co: [
    ['', '—'],
    ['INICIAL', 'Inicial'],
    ['CONTRATO_ASSINADO', 'Contrato assinado'],
    ['CANCELADO', 'Cancelado'],
    ['ENCERRADO', 'Encerrado']
  ]
};

// Ações que uma TRANSIÇÃO pode disparar. Repare que não há ação em situação
// nenhuma: presa ao estado, qualquer caminho que chegasse ali dispararia o
// efeito — inclusive uma correção manual de status feita para acertar um
// lançamento errado.
export const WF_SELOS = {
  pa: [
    ['', 'Sem selo'],
    ['INICIO', 'Início'],
    ['FIM_POSITIVO', 'Fim positivo — libera Venda'],
    ['FIM_NEGATIVO', 'Fim negativo — encerra']
  ],
  co: [
    ['', 'Sem selo'],
    ['INICIO', 'Início'],
    ['VENDIDO', 'Vendido — cria Repasse'],
    ['FIM_NEGATIVO', 'Fim negativo — encerra']
  ]
};

// Os selos do funil de Leads. Moram em a1_stages.selo, um por funil, e quem
// os põe é a1_crm_definir_selo (que tira o mesmo selo da outra etapa do funil
// na mesma transação). O que cada um faz está em src/pages/crm/main.js.
export const WF_SELOS_LEADS = [
  ['', 'Sem selo', 'Etapa do meio: o lead passa por ela sem nenhuma ação automática.'],
  [
    'AGENDAMENTO',
    'Agendamento de visita',
    'Ao mover o lead para esta etapa, abre o agendamento da visita, que vai para a agenda do corretor e da imobiliária.'
  ],
  [
    'PRE_ANALISE',
    'Iniciar pré-análise',
    'Só nesta etapa o lead pode virar pré-análise. Sem etapa com este selo no funil, a pré-análise sai de qualquer etapa.'
  ],
  [
    'EM_ATENDIMENTO',
    'Em atendimento',
    'Para onde a Central de atendimento manda o lead qualificado, já com o corretor da roleta. Sem etapa com este selo no funil, a Central cria uma logo depois da etapa de início.'
  ],
  ['GANHO', 'Ganho', 'Fim positivo do funil: conta como ganho no painel, qualquer que seja o nome da etapa.'],
  ['PERDIDO', 'Perdido', 'Fim negativo: ao mover o lead para cá, pede o motivo da perda.']
];
export const ROTULO_SELO_LEADS = Object.fromEntries(WF_SELOS_LEADS.map(([v, r]) => [v, r]));
// O seletor só aparece em Leads e com a coluna no banco (o SQL é rodado à mão:
// sem ela, gravar o selo falharia).
export function temSeloLeads() {
  return MODULE === 'crm' && (!stages.length || stages.some(s => 'selo' in s));
}

export const WF_ACOES = {
  pa: [
    ['', 'nenhuma'],
    ['ENABLE_COMMERCIAL', 'Habilitar Venda']
  ],
  co: [
    ['', 'nenhuma'],
    ['CREATE_REPASS', 'Criar cartão no Repasse']
  ]
};

// Ações que o banco aceita guardar e ninguém executa: a1_co_executar_acao só
// conhece CREATE_REPASS. Não são oferecidas; servem para dar nome ao que uma
// transição antiga ainda tenha gravado. Ver abrirTransicao.
export const WF_ACOES_SEM_EFEITO = {
  SEND_TO_SIGNATURE: 'Enviar para assinatura',
  MARK_CONTRACT_SIGNED: 'Marcar contrato assinado'
};

export const WF_REQUISITOS = {
  pa: [['documentos_aprovados', 'Exigir todos os documentos aprovados']],
  co: [['contrato_assinado', 'Exigir contrato assinado']]
};

const WF_DRIVERS = {
  // O de sempre. Fica explícito para o resto do código não ter caso especial.
  stages: {
    tabelaNo: 'a1_stages',
    tabelaLigacao: 'a1_stage_edges',
    temFlag: false,
    listarNos: async m =>
      fetch(`${A1.rest('a1_stages')}?module_key=eq.${m}&order=position.asc`, { headers: A1.headers() }).then(
        r => r.json()
      ),
    listarLigacoes: async () =>
      fetch(`${A1.rest('a1_stage_edges')}?order=id`, { headers: A1.headers() }).then(r => r.json()),
    paraTela: n => n,
    doFormulario: v => ({
      name: v.nome,
      color: v.cor,
      position: v.ordem,
      is_initial: v.inicial,
      is_final: v.final,
      is_pending: v.pendente,
      group_key: v.grupo
    }),
    novaLigacao: (de, para) => ({ from_id: de, to_id: para })
  },
  pa: adaptadorEsteira('a1_pa_situacoes', 'a1_pa_transicoes', 'pa'),
  co: adaptadorEsteira('a1_co_situacoes', 'a1_co_transicoes', 'co')
};

// Um só corpo para os dois módulos novos: as tabelas mudam de nome, o formato
// é o mesmo.
function adaptadorEsteira(tabelaNo, tabelaLigacao, tipo) {
  const FINAIS = ['APROVADO', 'REPROVADO', 'CANCELADO', 'ENCERRADO', 'CONTRATO_ASSINADO', 'VENCIDO'];
  return {
    tabelaNo,
    tabelaLigacao,
    temFlag: true,
    tipo,
    listarNos: async () => {
      const linhas = await fetch(`${A1.rest(tabelaNo)}?order=ordem.asc`, { headers: A1.headers() })
        .then(r => r.json())
        .catch(() => []);
      return (Array.isArray(linhas) ? linhas : []).map(l => ({
        id: l.id,
        name: l.nome,
        color: l.cor || '#6366f1',
        position: l.ordem ?? 0,
        pos_x: l.pos_x,
        pos_y: l.pos_y,
        // A classificação vira as marcas do quadro só para DESENHAR. O que se
        // grava de volta é a flag; as marcas não são campo.
        is_initial: l.flag === 'INICIAL',
        is_final: FINAIS.includes(l.flag),
        is_pending: l.flag === 'PENDENTE',
        flag: l.flag || '',
        selo: l.selo || '',
        sla_horas: l.sla_horas,
        ativo: l.ativo !== false
      }));
    },
    listarLigacoes: async () => {
      const linhas = await fetch(`${A1.rest(tabelaLigacao)}?ativo=is.true`, { headers: A1.headers() })
        .then(r => r.json())
        .catch(() => []);
      return (
        (Array.isArray(linhas) ? linhas : [])
          // Transição "de qualquer situação" (de_id nulo) não tem de onde sair no
          // desenho. Ela continua valendo no banco; aqui só não vira seta.
          .filter(l => l.de_id)
          .map(l => ({
            id: l.id,
            from_id: l.de_id,
            to_id: l.para_id,
            acao: l.acao || '',
            acao_modo: l.acao_modo || 'CONFIRMAR',
            requisitos: l.requisitos || {},
            papeis: l.papeis || []
          }))
      );
    },
    paraTela: n => n,
    doFormulario: v => ({
      nome: v.nome,
      cor: v.cor,
      ordem: v.ordem,
      flag: v.flag || null,
      selo: v.selo || null,
      sla_horas: v.sla,
      ativo: v.ativa !== false
    }),
    novaLigacao: (de, para) => ({
      de_id: de,
      para_id: para,
      papeis: [],
      requisitos: {},
      acao: null,
      acao_modo: 'CONFIRMAR',
      ativo: true
    })
  };
}

export function drv() {
  return WF_DRIVERS[(WF_MODULES.find(m => m.key === MODULE) || {}).drv || 'stages'];
}
export function ehEsteira() {
  return drv().temFlag;
}

// Os módulos como botões na própria barra, e não escondidos num seletor: o
// gestor abre o editor e vê de uma vez tudo que ele pode desenhar.
export function montarBotoesDeModulo(liberados) {
  const caixa = document.getElementById('wf-modulos');
  if (!caixa) return;
  const meus = WF_MODULES.filter(m => liberados.has(m.key));
  // Com um módulo só não há o que escolher. O seletor viraria enfeite.
  if (meus.length < 2) {
    caixa.style.display = 'none';
    return;
  }
  caixa.style.display = '';
  caixa.innerHTML = meus
    .map(
      m =>
        `<button type="button" class="wf-mod-btn" data-mod="${esc(m.key)}" data-acao="changeModule"
       title="Workflow de ${esc(m.label)}"><span aria-hidden="true">${m.icone}</span> ${esc(m.label)}</button>`
    )
    .join('');
  document.getElementById('module-sel').style.display = 'none';
}

export function marcarModuloAtivo() {
  document.querySelectorAll('.wf-mod-btn').forEach(b => b.classList.toggle('on', b.dataset.mod === MODULE));
}

// ─── Module switch ────────────────────────────────────────────────────────────
// /cliente/workflow/pre-analise. O endereço antigo (?module=PRE_ANALISE) vale.
export const enderecoDoModulo = m => m.toLowerCase().replace(/_/g, '-');
export const moduloDoEndereco = sub =>
  (WF_MODULES.find(m => m.key === sub || enderecoDoModulo(m.key) === sub) || { key: sub }).key;
export const ROTA = criarRota('workflow', sub => changeModule(moduloDoEndereco(sub || 'repasse')));

async function changeModule(m) {
  // A lista só traz o que o cliente tem, então não existe mais opção travada.
  // Ainda assim, quem chega pelo endereço de um módulo não liberado não passa:
  // o guarda de verdade é o RLS, este aqui só evita a tela vazia sem explicação.
  if (!document.querySelector(`#module-sel option[value="${m}"]`)) {
    toast('Módulo não liberado para este cliente', 'error');
    return;
  }
  definirModule(m);
  fecharTransicao();
  closeEditPanel();
  document.getElementById('module-sel').value = m;
  document.getElementById('wf-module-label').textContent =
    `— ${WF_MODULES.find(x => x.key === m)?.label || m}`;
  marcarModuloAtivo();
  await load();
}
