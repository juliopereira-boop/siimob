// ─── Configurações › Integrações ─────────────────────────────────────────
// /configuracoes/integracoes
// Cada conexão (Meta, WhatsApp, OpenAI) é um módulo de src/modules/integracoes;
// aqui ficam os botões da tela.
import {
  iaSalvar,
  iaTestar,
  iaUsarPlataforma,
  waConectar,
  waConferir,
  waCriarLeads,
  waDesconectar,
  woConectar,
  woConferir,
  woModeloApagar,
  woModeloCriar,
  woModeloNovo,
  woOpcao,
  woRemover
} from '../../../../modules/integracoes/conectores.js';
import {
  metaAbrirConfig,
  metaAbrirPaginas,
  metaAlternarAtivo,
  metaAtualizarFormularios,
  metaAtualizarLeads,
  metaCarregarStatus,
  metaConectar,
  metaDesconectar,
  metaFecharConfig,
  metaReprocessar,
  metaSalvarFormularios,
  metaSalvarPaginas,
  metaTodosFormularios
} from '../../../../modules/integracoes/meta.js';
import { acoes } from '../../../../shared/ui/acoes.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  metaConectar: () => metaConectar(),
  metaCarregarStatus: () => metaCarregarStatus(),
  metaAbrirConfig: () => metaAbrirConfig(),
  metaFecharConfig: () => metaFecharConfig(),
  metaAbrirPaginas: () => metaAbrirPaginas(),
  metaSalvarPaginas: () => metaSalvarPaginas(),
  metaSalvarFormularios: el => metaSalvarFormularios(el),
  metaReprocessar: () => metaReprocessar(),
  metaAtualizarLeads: () => metaAtualizarLeads(),
  metaAtualizarFormularios: () => metaAtualizarFormularios(),
  metaAlternarAtivo: () => metaAlternarAtivo(),
  metaDesconectar: () => metaDesconectar(),
  metaTodosFormularios: el => metaTodosFormularios(el),
  iaSalvar: () => iaSalvar(),
  iaTestar: () => iaTestar(),
  iaUsarPlataforma: () => iaUsarPlataforma(),
  waConectar: () => waConectar(),
  waConferir: () => waConferir(),
  waDesconectar: () => waDesconectar(),
  waCriarLeads: el => waCriarLeads(el),
  woConectar: () => woConectar(),
  woConferir: () => woConferir(),
  woRemover: () => woRemover(),
  woOpcao: el => woOpcao(el),
  woModeloNovo: () => woModeloNovo(),
  woModeloCriar: () => woModeloCriar(),
  woModeloApagar: el => woModeloApagar(el)
});
