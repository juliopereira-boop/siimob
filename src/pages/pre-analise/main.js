import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { a1GeralCarregar, a1GeralPermite } from '../../modules/configuracoes/regras-gerais.js';
import { A1 } from '../../shared/api/config.js';
import {
  a1HasModule,
  a1RefreshPartnerPerms,
  a1RequireAuth,
  a1RequireModule,
  a1StartHeartbeat
} from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { a1MontarShell, a1VistaDaURL } from '../../shared/ui/modulo-shell.js';
import { exporVariavel } from '../../shared/utils/expor.js';
import { buscarDados, carregar, carregarRegrasPA } from './dados.js';
import { G } from './estado.js';
import { perm, semAcessoAoModulo } from './regras.js';
import { abrirDoLeadSeVeio } from './telas/assistente.js';
import { aplicarVista } from './telas/fila.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  cancelarPessoaAdicional: () => {
    document.getElementById('pa-adicionar-pessoa').style.display = 'none';
  },
  saiuDaColuna: el => el.classList.remove('drag-over'),
  soltouCartao: el => el.classList.remove('dragging')
});

exporVariavel('G', () => G);

// ─── boot ────────────────────────────────────────────────────────────────────
async function init() {
  try {
    G.user = a1RequireAuth();
  } catch {
    return;
  }
  // A licença é perguntada junto com a permissão da pessoa, e não depois dela.
  a1HasModule('PRE_ANALISE');
  await a1RefreshPartnerPerms();
  G.user = A1.user || G.user;
  try {
    await a1RequireModule('PRE_ANALISE');
  } catch {
    return;
  }
  G.slug = A1.slug;

  // pa_ver é a porta do módulo, e até agora ninguém a lia: a chave existia no
  // cadastro e não fazia nada. Licença do cliente e permissão da pessoa são
  // duas perguntas — a1RequireModule responde a primeira, esta responde a
  // segunda. A recusa que vale continua sendo do banco; isto evita a tela
  // montada e o "por que não aparece nada?".
  if (!perm('pa_ver')) {
    semAcessoAoModulo();
    return;
  }

  // Licença e permissão conferidas: a fila, as regras do cliente e a regra-mãe
  // saem juntas, enquanto o cabeçalho é montado.
  const _dados = buscarDados();
  const _regras = carregarRegrasPA();
  const _geral = a1GeralCarregar();

  // Cabeçalho e abas vêm do shell — os mesmos de Dashboard, Repasse e Venda.
  // O botão de criar entra como ação do cabeçalho, e não como um botão solto
  // desta tela, para não voltarmos a ter duas barras diferentes no produto.
  // O shell devolve quais modulos o cliente TEM. Descartar esse retorno era o
  // que fazia esta tela anunciar a Venda — aba no dossie, botao de
  // habilitar e consulta a a1_comerciais — para cliente que nao comprou o
  // modulo. A tabela nao devolveria linha nenhuma, mas a promessa na tela ja e
  // o problema: o modulo desligado nao pode nem aparecer.
  const temModulo = await a1MontarShell(document.getElementById('shell'), {
    ativo: 'PRE_ANALISE',
    vista: a1VistaDaURL(),
    acoes:
      '<button class="btn-hdr btn-hdr-primary" id="btn-nova" data-acao="abrirAssistente">+ Nova Pré-análise</button>'
  });
  G.temComercial = temModulo && temModulo.COMERCIAL === true;
  // Perfil construtora: com a Disposição, a unidade sai da ficha (bloco e
  // unidade em vez de texto), a avaliação sai do mapa de preço e o "Iniciar
  // venda" vira "Reservar unidade", que abre o mapa com o cliente preenchido.
  G.temDisposicao = temModulo && temModulo.DISPOSICAO === true;
  G.regras = await _regras;
  if (!G.temComercial) {
    const abaCo = document.querySelector('#dos-tabs [data-dt="comercial"]');
    if (abaCo) abaCo.remove();
  }
  // pa_criar, e não criar_repasses: a chave do Repasse decidia o botão da
  // Pré-análise. O gestor marcava "Criar pré-análise" no cadastro e nada
  // acontecia — a tela perguntava outra coisa. Relatado em produção.
  // Duas travas, nesta ordem. A REGRA DO CLIENTE vem antes: se a operação
  // decidiu que pré-análise não nasce solta, o botão some para todo mundo,
  // inclusive para quem tem a chave — e inclusive para o gestor. Só depois vale
  // a permissão da pessoa.
  G.geral = await _geral;
  const _podeCriarPa = a1GeralPermite(G.geral, 'criar_pre_analise_avulsa') && perm('pa_criar');
  if (!_podeCriarPa) document.getElementById('btn-nova').style.display = 'none';

  aplicarVista();
  a1StartHeartbeat('pre-analise');
  await carregar(_dados);
  // O assistente vindo de um Lead usa exatamente a mesma lista de
  // empreendimentos do fluxo normal. Antes ele era aberto acima, enquanto
  // `carregar()` ainda não tinha preenchido G.empreendimentos; por isso o
  // mesmo usuário via empreendimentos no botão principal e uma lista vazia
  // quando chegava pelo Lead.
  abrirDoLeadSeVeio();
}

// ─── A unidade de interesse ──────────────────────────────────────────────────
// Sem a Disposição, é o texto de sempre. Com ela, bloco e unidade saem das
// fichas do empreendimento, e o valor de avaliação vem do mapa de preço que
// vale (editável: a avaliação do banco pode chegar diferente).
G.unidadesCad = {};

document.addEventListener('keydown', e => {
  if (e.key === 'Escape')
    document.querySelectorAll('.modal-bg:not(.hidden)').forEach(m => m.classList.add('hidden'));
});
init();
