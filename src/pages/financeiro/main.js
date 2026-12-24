// ─── Módulo Financeiro (financeiro) · fase 1 ─────────────────────────────────
//
// O PEDIDO DO DONO
//   "crie o modulo financeiro (...) completo, ligado aos demais modulos (...)
//    principalmente comissao, calcular as regras de comissao certinho".
//
// COMO FUNCIONA
//   - Os negócios nascem nos outros módulos (banco: 2026-11-26_financeiro.sql):
//     lead no GANHO (sem o módulo Venda), venda no VENDIDO, Repasse/Registro na
//     etapa escolhida em Cadastros, e a taxa de administração da Locação.
//     Também dá para lançar um negócio à mão.
//   - Cada negócio recebe as comissões pelas Regras: o que a empresa recebe e
//     o que ela paga a cada participante. A comissão "ao receber" libera na
//     proporção do que a empresa já recebeu; a liberada vira conta a pagar.
//   - Gestor (ou parceiro com gerir_financeiro) vê tudo. O parceiro sem a
//     permissão vê só "Minhas comissões" (a1_fin_minhas_comissoes).
//   - Dinheiro (baixa, estorno, recálculo, cancelamento, liberação) passa por
//     função. Tudo que vem do banco passa por esc().
import '../../shared/ui/avisos.js';
import { F } from '../../modules/financeiro/ctx.js';
import { a1RequireAuth, a1RequireModule, a1StartHeartbeat } from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { a1MontarShell } from '../../shared/ui/modulo-shell.js';
import { carregar, executar, gravar, ler, rpc } from './banco.js';
import {
  abrirModal,
  aviso,
  brl,
  campo,
  data,
  fecharModal,
  kpi,
  marcado,
  mes,
  motivo,
  num,
  opcoes,
  opcoesLista,
  selo,
  tabela
} from './base.js';
import { ROTA, desenhar, desenharConteudo } from './desenho.js';
import { ERROS, FORMAS, G, VISTAS, VISTA_PARCEIRO } from './estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnPartMenos: el => el.closest('.fn-part')?.remove()
});

// ─── Início ──────────────────────────────────────────────────────────────────
async function init() {
  try {
    a1RequireAuth();
  } catch {
    return;
  }
  try {
    await a1RequireModule('financeiro');
  } catch {
    return;
  }
  // Quem gere o Financeiro? O banco responde: a1_fin_iniciar só passa para o
  // gestor (ou quem tem gerir_financeiro), e já prepara categorias e o Caixa.
  Object.assign(F, {
    G,
    ERROS,
    FORMAS,
    rpc,
    ler,
    gravar,
    motivo,
    executar,
    aviso,
    abrirModal,
    fecharModal,
    desenharConteudo,
    campo,
    marcado,
    opcoes,
    opcoesLista,
    tabela,
    kpi,
    selo,
    brl,
    data,
    mes,
    num
  });
  G.gestor = await rpc('a1_fin_iniciar', {})
    .then(() => true)
    .catch(() => false);
  const v = ROTA.inicial('vista') || 'painel';
  G.vista = VISTAS[v] ? v : 'painel';
  if (G.vista !== v) ROTA.trocar('');
  await a1MontarShell(document.getElementById('sb-casco'), {
    ativo: 'financeiro',
    sub: G.gestor
      ? Object.entries(VISTAS).map(([k, [rot]]) => ({ rot, chave: k, ativo: k === G.vista, acao: 'fnVista' }))
      : [{ rot: VISTA_PARCEIRO[0], chave: 'minhas', ativo: true, acao: 'fnVista' }]
  });
  a1StartHeartbeat('financeiro');
  await carregar().catch(() => aviso('Não foi possível carregar o Financeiro agora.', 'erro'));
  desenhar();
}

init();
