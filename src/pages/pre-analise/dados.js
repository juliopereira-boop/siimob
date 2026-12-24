// ─── Pré-análise › Carga ─────────────────────────────────────────────────
// O que vem do banco ao abrir.
import { a1DocsFaltando, a1DocsPadrao } from '../../modules/documentos/documentos.js';
import { A1 } from '../../shared/api/config.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { G } from './estado.js';
import { renderVista } from './telas/fila.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  carregar
});

// As regras da pré-análise do cliente (Configurações). Sem resposta, nada é
// exigido pela tela; quem exige de verdade é o banco (zzz_a1_pa_regras).
export async function carregarRegrasPA() {
  try {
    const r = await fetch(A1.rpc('a1_pa_regras_vigentes'), {
      method: 'POST',
      headers: A1.headers(),
      body: '{}'
    });
    if (!r.ok) return {};
    const j = await r.json();
    return j && typeof j === 'object' ? j : {};
  } catch {
    return {};
  }
}

export function buscarDados() {
  const h = { headers: A1.headers() };
  return Promise.all([
    fetch(`${A1.rest('a1_pa_situacoes')}?ativo=is.true&order=ordem.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_pa_transicoes')}?ativo=is.true`, h)
      .then(r => r.json())
      .catch(() => []),
    A1.buscarTudo(`${A1.rest('a1_pre_analises')}?order=criado_em.desc`),
    // `extra` vem junto porque é onde mora a imobiliária do corretor
    // (extra.imobiliaria_id). Pedir só id,name é o que deixava o assistente
    // sem como saber de que imobiliária é quem está cadastrando — e o PostgREST
    // entrega exatamente as colunas pedidas, sem avisar que faltou uma.
    fetch(`${A1.rest('a1_partners')}?type=eq.corretor&select=id,name,extra&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_partners')}?type=eq.imobiliaria&select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_developments')}?select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    // Os tipos de documento sao cadastrados em Configuracoes > Tipos de
    // documento, na aba deste modulo. Sem esta leitura, o cadastro existia e
    // nao valia nada: a tela oferecia uma lista cravada no HTML, e o gestor
    // configurava no vazio.
    fetch(`${A1.rest('a1_config')}?key=eq.doc_types&select=value`, h)
      .then(r => r.json())
      .catch(() => []),
    // ── Os três campos de gente ────────────────────────────────────────────
    // A EMPRESA CORRESPONDENTE NÃO SAI DE a1_partners. Ela é linha de
    // a1_corr_empresas, e é para lá que apontam tanto a1_partners.empresa_id
    // quanto a1_pre_analises.empresa_id — é esse o id que a1_empresa_ator()
    // compara dentro de a1_pa_visivel(). Alimentar este seletor com parceiros
    // gravaria um id que a política nunca casa: o correspondente deixaria de
    // enxergar o processo da própria empresa, e a tela não daria nenhum sinal.
    fetch(`${A1.rest('a1_corr_empresas')}?select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    // Estes dois, sim, são parceiros filtrados por tipo.
    fetch(`${A1.rest('a1_partners')}?type=eq.cca&select=id,name,empresa_id&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_partners')}?type=eq.analista&select=id,name,empresa_id&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    // SONDA DE COLUNA NOVA. O SQL deste sistema é rodado à mão pelo dono, no
    // editor do Supabase — existe uma janela real entre a tela subir e a coluna
    // existir. Nessa janela, um PATCH citando analista_id devolve 400 e derruba
    // o salvamento INTEIRO, levando junto os campos que sempre funcionaram.
    // Uma pergunta barata, em paralelo com o resto, evita isso. Pode sair daqui
    // quando todos os clientes tiverem rodado o SQL do analista.
    fetch(`${A1.rest('a1_pre_analises')}?select=analista_id&limit=1`, h)
      .then(r => r.ok)
      .catch(() => false),
    fetch(A1.rpc('a1_checklist_resumo'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_modulo: 'PRE_ANALISE' })
    })
      .then(r => (r.ok ? r.json() : {}))
      .catch(() => {}),
    fetch(A1.rpc('a1_pa_ciclo_estado'), { method: 'POST', headers: A1.headers(), body: '{}' })
      .then(r => (r.ok ? r.json() : {}))
      .catch(() => ({})),
    // O cadastro de quem está logado, quando é parceiro. É de lá que sai a
    // imobiliária dele — e a lista de corretores acima pode nem trazê-lo (o
    // analista e o correspondente não são type=corretor).
    G.user && G.user.role === 'partner' && G.user.id
      ? fetch(`${A1.rest('a1_partners')}?id=eq.${G.user.id}&select=id,name,extra`, h)
          .then(r => r.json())
          .catch(() => [])
      : []
  ]);
}
export async function carregar(dados = buscarDados()) {
  const [sit, tr, pre, corr, imob, empr, cfg, emps, ccas, anas, sonda, resumoChecklist, cicloEstado, meu] =
    await dados;
  G.situacoes = Array.isArray(sit) ? sit : [];
  G.transicoes = Array.isArray(tr) ? tr : [];
  G.lista = pre && Array.isArray(pre.linhas) ? pre.linhas : [];
  G.corretores = Array.isArray(corr) ? corr : [];
  G.imobiliarias = Array.isArray(imob) ? imob : [];
  G.empreendimentos = Array.isArray(empr) ? empr : [];
  G.empresasCorr = Array.isArray(emps) ? emps : [];
  G.correspondentes = Array.isArray(ccas) ? ccas : [];
  G.analistas = Array.isArray(anas) ? anas : [];
  G.temColunaAnalista = sonda === true;
  G.resumoChecklist = resumoChecklist && typeof resumoChecklist === 'object' ? resumoChecklist : {};
  G.roteamentoAnalistas = cicloEstado && cicloEstado.ativo === true;
  // O PostgREST devolve todas as colunas quando não há `select=`, inclusive as
  // nulas — então a PRESENÇA da chave é a resposta sobre a coluna existir.
  G.temSelo = !!G.situacoes.length && 'selo' in G.situacoes[0];
  G.tiposDoc = lerTiposDoc(cfg);

  G.meuParceiro = (Array.isArray(meu) && meu[0]) || null;

  // Os nomes dos clientes vêm dos participantes. Uma consulta só para a fila
  // inteira, em vez de uma por linha.
  await carregarTitulares();
  preencherFiltros();
  renderVista();
}

async function carregarTitulares() {
  G.titulares = {};
  if (!G.lista.length) return;
  // in.(todos os ids) estourava a URL antes de o volume chegar perto do que o
  // banco aguenta: a ~450 pre-analises o servidor devolve 414 e o titular some
  // de TODA linha, em silencio. buscarPorIds quebra em lotes que cabem.
  const linhas = await A1.buscarPorIds(
    `${A1.rest('a1_pa_participantes')}?papel=eq.TITULAR&select=pre_analise_id,pessoa_id,renda_declarada`,
    'pre_analise_id',
    G.lista.map(p => p.id)
  );
  const pids = [...new Set(linhas.map(l => l.pessoa_id).filter(Boolean))];
  if (pids.length) {
    (
      await A1.buscarPorIds(`${A1.rest('a1_pa_pessoas')}?select=id,nome,documento,telefone`, 'id', pids)
    ).forEach(p => {
      G.pessoas[p.id] = p;
    });
  }
  linhas.forEach(l => {
    G.titulares[l.pre_analise_id] = G.pessoas[l.pessoa_id] || null;
  });
}

function preencherFiltros() {
  const fs = document.getElementById('f-situacao');
  fs.innerHTML =
    '<option value="">Todas as situações</option>' +
    G.situacoes.map(s => `<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('');
  const fc = document.getElementById('f-corretor');
  fc.innerHTML =
    '<option value="">Todos os corretores</option>' +
    G.corretores.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  const fe = document.getElementById('f-empr');
  fe.innerHTML =
    '<option value="">Todos os empreendimentos</option>' +
    G.empreendimentos.map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');
}

// Tipos cadastrados pelo gestor para ESTE modulo. Cliente que ainda nao
// configurou nada continua com uma lista util em vez de um seletor vazio — o
// dia 1 de um modulo novo nao pode ser uma tela travada.
//
// A lista mora em src/modules/documentos/documentos.js porque Configuracoes oferece a MESMA lista
// no botao "Usar lista padrao". Duas copias divergiriam, e o gestor acabaria
// adotando em Configuracoes uma lista diferente da que a tela mostra.
export const TIPOS_DOC_PADRAO = a1DocsPadrao('PRE_ANALISE');

function lerTiposDoc(cfg) {
  let lista = [];
  try {
    lista = JSON.parse((cfg && cfg[0] && cfg[0].value) || '[]');
  } catch {
    lista = [];
  }
  if (!Array.isArray(lista)) lista = [];
  // O cru fica guardado: o seletor precisa só dos nomes, mas a regra de
  // documento obrigatorio precisa da marca, que se perderia no .map(name).
  G.tiposDocCru = lista;
  const meus = lista
    .filter(t => t && t.module === 'PRE_ANALISE' && t.active !== false && t.name)
    .map(t => String(t.name));
  return meus.length ? meus : TIPOS_DOC_PADRAO;
}

// Documento obrigatorio: quais faltam nesta pre-analise. Documento REPROVADO ou
// SUBSTITUIDO nao conta como entregue — o tipo continua faltando. E a mesma
// conta que a1_pa_docs_faltando faz no banco, que e quem tranca de verdade.
function docsObrigatoriosFaltando() {
  const entregues = (G.atualDocs || [])
    .filter(d => d && !['REPROVADO', 'SUBSTITUIDO', 'PENDENTE_ENVIO'].includes(d.status))
    .map(d => d.tipo);
  return a1DocsFaltando(G.tiposDocCru || [], 'PRE_ANALISE', entregues);
}
