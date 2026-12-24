// ─── Central › Leitura ───────────────────────────────────────────────────
// Só relê o que mudou.
import { A1 } from '../../shared/api/config.js';
import { mensagensDeWhatsApp } from '../../modules/leads/mensagens-padrao.js';
import { G } from './estado.js';

// ─── Leitura ─────────────────────────────────────────────────────────────────
const COLUNAS_CONVERSA =
  'id,case_id,canal,status,pendente,corretor_nome,resultado,finalizado_por,finalizado_em,ultima_em,ultima_previa,versao,criado_em,elia_ativa';
const COLUNAS_LEAD =
  'id,client_name,client_phone,client_email,client_cpf,development,partner_name,stage_id,stage_name,broker_name,real_estate_name,observations,payload,created_at';

// A cada 8 segundos esta tela relia TODAS as conversas e TODOS os leads delas, de
// 100 em 100, um lote esperando o outro. Com 300 conversas eram cinco idas ao
// banco por ciclo, em cada aba aberta, para quase sempre descobrir que nada
// mudou. Agora o ciclo pergunta só pelo que mexeu desde a última resposta, e lê
// lead novo apenas quando aparece uma conversa que ele não conhece (ou que
// mudou). A leitura inteira continua existindo: ao abrir, depois de uma ação
// daqui, ao voltar para a aba e a cada cinco minutos. É ela que tira da lista o
// que deixou de ser visível para a pessoa.
export const RELER_TUDO_MS = 5 * 60_000;
// O relógio do banco e a gravação fora de ordem: olha cinco minutos para trás.
const MARGEM_MS = 5 * 60_000;
export let ultimaLeituraInteira = 0;

const impressao = (/** @type {any[]} */ l) =>
  l.map(c => COLUNAS_CONVERSA.split(',').map(k => c[k])).join('|');

/** Devolve true quando algo mudou na lista. */
export async function lerConversas(tudo = true) {
  const base = `${A1.rest('a1_atendimentos')}?select=${COLUNAS_CONVERSA}&order=ultima_em.desc`;
  let recentes = '';
  if (!tudo && G.conversas.length) {
    const ultima = G.conversas.reduce((m, c) => (c.ultima_em > m ? c.ultima_em : m), '');
    const desde = encodeURIComponent(new Date(new Date(ultima).getTime() - MARGEM_MS).toISOString());
    // A conversa aberta vem sempre: outra pessoa pode ter salvo a qualificação
    // dela, e isso não mexe na data da última mensagem.
    recentes = G.aberta
      ? `&or=(ultima_em.gte.${desde},id.eq.${encodeURIComponent(G.aberta)})`
      : `&ultima_em=gte.${desde}`;
  }
  const r = await A1.buscarTudo(base + recentes).catch(() => null);
  // Falhou: fica o que está na tela. Esvaziar a fila por uma queda de rede faria
  // a pessoa achar que não há ninguém esperando.
  if (!r || (r.erro && !r.linhas.length)) return false;
  const conhecidas = new Map(G.conversas.map(c => [c.id, c]));
  let lista = r.linhas;
  if (recentes) {
    const novas = new Map(lista.map(c => [c.id, c]));
    lista = [...lista, ...G.conversas.filter(c => !novas.has(c.id))].sort((a, b) =>
      a.ultima_em < b.ultima_em ? 1 : a.ultima_em > b.ultima_em ? -1 : 0
    );
  } else ultimaLeituraInteira = Date.now();

  const faltam = r.linhas
    .filter(c => {
      if (!G.leads[c.case_id]) return true;
      if (!recentes) return true;
      const antes = conhecidas.get(c.id);
      return !antes || antes.versao !== c.versao;
    })
    .map(c => c.case_id);
  const leads = await A1.buscarPorIds(`${A1.rest('a1_cases')}?select=${COLUNAS_LEAD}`, 'id', faltam);
  for (const l of leads) G.leads[l.id] = l;
  const mudou = leads.length > 0 || impressao(lista) !== impressao(G.conversas);
  G.conversas = lista;
  return mudou;
}

// Troca de corretor ou de atendente (humano ou EliA) nem sempre mexe na data da
// última mensagem, e o ciclo curto não a veria. De tempos em tempos confere só
// id e versão: diferente do que está na tela, a leitura inteira roda na hora.
export async function listaEnvelheceu() {
  const r = await A1.buscarTudo(
    `${A1.rest('a1_atendimentos')}?select=id,versao,ultima_em&order=ultima_em.desc`
  ).catch(() => null);
  if (!r || r.erro) return false;
  const aqui = new Map(G.conversas.map(c => [c.id, c.versao]));
  return r.linhas.length !== aqui.size || r.linhas.some(c => aqui.get(c.id) !== c.versao);
}

export async function lerMensagens(id) {
  const r = await fetch(
    `${A1.rest('a1_atendimento_mensagens')}?atendimento_id=eq.${encodeURIComponent(id)}&select=id,autor_tipo,autor_nome,tipo,corpo,criado_em,externo,canal,entrega&order=criado_em.asc`,
    { headers: A1.headers() }
  )
    .then(x => (x.ok ? x.json() : []))
    .catch(() => []);
  return Array.isArray(r) ? r : [];
}

export async function lerProximo() {
  if (!G.gestor) return;
  G.proximo = await fetch(A1.rpc('a1_roleta_proximo_nome'), {
    method: 'POST',
    headers: A1.headers(),
    body: '{}'
  })
    .then(x => (x.ok ? x.json() : null))
    .catch(() => null);
}

export async function lerMotivos() {
  const rows = await fetch(`${A1.rest('a1_config')}?key=eq.crm_cad_motivos_perda&select=value`, {
    headers: A1.headers()
  })
    .then(x => (x.ok ? x.json() : []))
    .catch(() => []);
  try {
    const lista = JSON.parse((rows && rows[0] && rows[0].value) || '[]');
    G.motivos = (Array.isArray(lista) ? lista : [])
      .filter(m => m && m.name && m.active !== false)
      .map(m => m.name);
  } catch {
    G.motivos = [];
  }
}

export async function lerMensagensPadrao() {
  const rows = await fetch(`${A1.rest('a1_config')}?key=eq.crm_cad_modelos_msg&select=value`, {
    headers: A1.headers()
  })
    .then(x => (x.ok ? x.json() : []))
    .catch(() => []);
  try {
    G.mensagens = mensagensDeWhatsApp(JSON.parse((rows && rows[0] && rows[0].value) || '[]'));
  } catch {
    G.mensagens = [];
  }
}

// O corretor pode ter etapa só para ver, e nela o banco recusa a mensagem. Sem
// conseguir ler, fica como se tivesse todas: quem decide é o banco.
export async function lerMinhasEtapas() {
  if (G.gestor || G.user?.type !== 'corretor') return;
  const eu = await fetch(
    `${A1.rest('a1_partners')}?id=eq.${encodeURIComponent(G.user.id)}&select=permissions`,
    {
      headers: A1.headers()
    }
  )
    .then(x => (x.ok ? x.json() : []))
    .catch(() => []);
  const mapa = eu && eu[0] && eu[0].permissions && eu[0].permissions.crm_etapas;
  G.etapas = mapa && typeof mapa === 'object' ? mapa : null;
}

export async function lerWhatsapp() {
  try {
    const r = await fetch(A1.rpc('a1_wa_ligado'), { method: 'POST', headers: A1.headers(), body: '{}' });
    const b = r.ok ? await r.json() : null;
    G.wa =
      b && typeof b === 'object'
        ? {
            ligado: b.ligado === true,
            oficial: b.oficial === true,
            reserva: b.reserva === true,
            pausado_ate: b.pausado_ate || null,
            pausa_motivo: b.pausa_motivo || null
          }
        : { ligado: false };
  } catch {
    G.wa = { ligado: false };
  }
}
