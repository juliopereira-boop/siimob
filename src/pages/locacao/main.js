// ─── Módulo Locação (LOCACAO) · fases 1 e 2 ──────────────────────────────────
//
// O PEDIDO DO DONO
//   "Agora vamos criar o módulo de locação". Fase 1 escolhida: cadastro próprio
//   de imóveis + contrato + cobranças + repasse ao proprietário.
//
// COMO FUNCIONA
//   - Só o gestor do cliente, com a licença LOCACAO (o banco confere: RLS e
//     funções em database/migrations/2026-11-25_locacao.sql).
//   - Cadastros (pessoas, imóveis, donos, lançamentos, contrato em rascunho)
//     gravam direto. Dinheiro passa por função: gerar cobranças, baixar,
//     estornar, cancelar, pagar repasse, ativar e encerrar contrato.
//   - Vistas na sub-barra: Painel, Contratos, Cobranças, Repasses, Imóveis,
//     Pessoas e Vistorias (/locacao/<vista>). Tudo que vem do banco passa por esc();
//     CPF, telefone e e-mail ficam foscos pela proteção LGPD do casco.
//   - Fase 2 (database/migrations/2026-11-26_locacao_fase2.sql): ID automático
//     (CT-0001, IM-0001), documento do contrato a partir de modelo
//     (src/modules/locacao/documentos.js), reajuste pelo índice, renovação,
//     rescisão com multa proporcional e vistoria (src/modules/locacao/vistorias.js).
import '../../shared/ui/avisos.js';
// Só registra as ações do documento.
import '../../modules/locacao/documentos.js';
import {
  G,
  aviso,
  carregar,
  executar,
  fecharModal,
  ganchos,
  mes,
  rpc,
  salvarModal
} from '../../modules/locacao/base.js';
import { A1 } from '../../shared/api/config.js';
import { a1RequireAuth, a1RequireModule, a1StartHeartbeat } from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { a1MontarShell } from '../../shared/ui/modulo-shell.js';
import { ROTA, desenhar } from './desenho.js';
import { VISTAS } from './estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lcFechar: () => fecharModal(),
  lcFecharFundo: (el, ev) => {
    if (ev.target === el) fecharModal();
  },
  lcSalvarModal: () => salvarModal(),
  lcEncargoMenos: el => el.closest('.lc-encargo')?.remove(),
  lcAtivar: el =>
    executar(
      () => rpc('a1_lc_ativar_contrato', { p_contrato: el.dataset.id }),
      'Contrato ativado. O imóvel passou para Alugado.'
    ),
  lcGerarDoContrato: el =>
    executar(
      async () => {
        const r = await rpc('a1_lc_gerar_cobrancas', {
          p_competencia: `${G.filtro.competencia}-01`,
          p_contrato: el.dataset.id
        });
        if (!r.criadas)
          throw new Error(
            `A cobrança de ${mes(G.filtro.competencia)} já existe ou o contrato não cobre este mês.`
          );
      },
      `Cobrança de ${mes(G.filtro.competencia)} gerada.`
    ),
  lcGerarMes: () =>
    executar(async () => {
      const r = await rpc('a1_lc_gerar_cobrancas', { p_competencia: `${G.filtro.competencia}-01` });
      aviso(`${r.criadas || 0} cobrança(s) gerada(s) para ${mes(G.filtro.competencia)}.`);
    }, ''),
  lcEstornar: el => {
    const b = G.cobrancas.find(x => x.id === el.dataset.id);
    if (!b || !confirm('Estornar a baixa desta cobrança? Os repasses dela (ainda não pagos) serão apagados.'))
      return;
    executar(
      () => rpc('a1_lc_estornar_cobranca', { p_cobranca: b.id, p_versao: b.versao }),
      'Baixa estornada.'
    );
  }
});

// ─── Início ──────────────────────────────────────────────────────────────────
async function init() {
  let user;
  try {
    user = a1RequireAuth();
  } catch {
    return;
  }
  // Locação é do gestor: o banco só abre as tabelas para quem não é parceiro.
  if (user.role === 'partner') {
    location.href = `/${encodeURIComponent(A1.slug || '')}/dashboard`;
    return;
  }
  try {
    await a1RequireModule('LOCACAO');
  } catch {
    return;
  }
  const v = ROTA.inicial('vista') || 'painel';
  G.vista = VISTAS[v] ? v : 'painel';
  if (G.vista !== v) ROTA.trocar('');
  await a1MontarShell(document.getElementById('sb-casco'), {
    ativo: 'LOCACAO',
    sub: Object.entries(VISTAS).map(([k, [rot]]) => ({
      rot,
      chave: k,
      ativo: k === G.vista,
      acao: 'lcVista'
    }))
  });
  a1StartHeartbeat('locacao');
  ganchos.redesenhar = desenhar;
  await carregar().catch(() => aviso('Não foi possível carregar a Locação agora.', 'erro'));
  desenhar();
}

init();
