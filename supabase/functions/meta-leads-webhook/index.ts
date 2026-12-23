// Edge Function meta-leads-webhook (verify_jwt = false). A lógica está em
// handler.mjs (recebimento) e processa.mjs (aviso → lead), testadas em Node.
// Aqui só se ligam o banco (chave de serviço) e a Graph API.
import { createHandler } from './handler.mjs';
import { criarGraph, criarProcessador, criarSincronizador } from './processa.mjs';
import { criarFilaAvisos, criarRegistro, sincronizarTodas } from './avisos.mjs';

const base = Deno.env.get('SUPABASE_URL') || '';
const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const cab = (extra: Record<string, string> = {}) => ({
  apikey: chave,
  Authorization: `Bearer ${chave}`,
  'Content-Type': 'application/json',
  ...extra
});

async function rest(caminho: string, init: RequestInit = {}) {
  if (!base || !chave) throw new Error('Database unavailable');
  const r = await fetch(`${base}/rest/v1/${caminho}`, {
    ...init,
    headers: cab((init.headers as Record<string, string>) || {}),
    signal: AbortSignal.timeout(12000)
  });
  if (!r.ok) throw Object.assign(new Error(`database ${r.status}`), { status: r.status });
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const q = (v: Record<string, string>) => {
  const p = new URLSearchParams();
  for (const [k, x] of Object.entries(v)) p.set(k, `eq.${x}`);
  return p;
};

const db = {
  async pagina(pageId: string) {
    // '*': funciona antes e depois da coluna todos_formularios existir.
    const p = q({ page_id: pageId });
    p.set('select', '*');
    return (await rest(`siimob_meta_pages?${p}`))?.[0] || null;
  },
  async formulario(tenantId: string, pageId: string, formId: string) {
    const p = q({ tenant_id: tenantId, page_id: pageId, form_id: formId });
    p.set('select', 'selected,funil,form_name');
    return (await rest(`siimob_meta_forms?${p}`))?.[0] || null;
  },
  async conexao(tenantId: string) {
    const p = q({ tenant_id: tenantId });
    p.set('select', '*'); // idem para "ativo"; nada daqui sai do servidor
    return (await rest(`siimob_meta_connections?${p}`))?.[0] || null;
  },
  async paginasDaEmpresa(tenantId: string) {
    const p = q({ tenant_id: tenantId });
    p.set('select', '*');
    return (await rest(`siimob_meta_pages?${p}`)) || [];
  },
  async formulariosMarcados(tenantId: string) {
    const p = q({ tenant_id: tenantId, selected: 'true' });
    p.set('select', 'page_id,form_id');
    return (await rest(`siimob_meta_forms?${p}`)) || [];
  },
  async criarLead(args: Record<string, unknown>) {
    return await rest('rpc/a1_integracao_criar_lead', { method: 'POST', body: JSON.stringify(args) });
  }
};

const graph = criarGraph();
const processar = criarProcessador({ db, graph });
const sincronizar = criarSincronizador({ db, graph });

async function marcar(
  ev: { page_id: string; leadgen_id: string },
  r: Record<string, unknown>,
  tentativas: number
) {
  const p = q({ page_id: ev.page_id, leadgen_id: ev.leadgen_id });
  await rest(`siimob_meta_webhook_events?${p}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      tenant_id: r.tenant_id ?? null,
      status: r.status,
      detalhe: r.detalhe ?? null,
      case_id: r.case_id ?? null,
      tentativas,
      processado_em: new Date().toISOString()
    })
  });
}

async function processarLista(
  eventos: Array<{ page_id: string; leadgen_id: string; form_id: string; tentativas?: number }>
) {
  const resumo: Record<string, number> = {};
  for (const ev of eventos) {
    let r: Record<string, unknown>;
    try {
      r = await processar(ev);
    } catch {
      r = { status: 'erro', detalhe: 'falha_interna' };
    }
    resumo[String(r.status)] = (resumo[String(r.status)] || 0) + 1;
    console.warn(
      `meta webhook: lead=${ev.leadgen_id} page=${ev.page_id} form=${ev.form_id} -> ${String(r.status)}${r.detalhe ? ' (' + String(r.detalhe) + ')' : ''}`
    );
    try {
      await marcar(ev, r, (ev.tentativas || 0) + 1);
    } catch {
      /* o aviso fica como estava e pode ser tentado de novo */
    }
  }
  return resumo;
}

async function guardarAvisos(events: Array<{ page_id: string; leadgen_id: string; form_id: string }>) {
  const url = new URL('/rest/v1/siimob_meta_webhook_events', base);
  url.searchParams.set('on_conflict', 'page_id,leadgen_id');
  const res = await fetch(url, {
    method: 'POST',
    headers: cab({ Prefer: 'resolution=ignore-duplicates,return=minimal' }),
    body: JSON.stringify(events),
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error('Event storage failed');
}

// A Meta pode reenviar o mesmo aviso, e a busca direta traz de novo os já
// conhecidos: só os que ainda não viraram lead seguem (avisos.mjs).
const fila = criarFilaAvisos({
  async consultar(pagina: string, leads: string[]) {
    const p = q({ page_id: pagina });
    p.set('leadgen_id', `in.(${leads.join(',')})`); // só dígitos, conferidos na entrada
    p.set('select', 'page_id,leadgen_id,form_id,status,tentativas');
    return (await rest(`siimob_meta_webhook_events?${p}`)) || [];
  },
  gravar: guardarAvisos,
  processar: processarLista
});
const registrar = criarRegistro((m: string) => console.warn(m));

async function sincronizarEmpresa(tenantId: string) {
  const { avisos, falhas = [], detalhe } = await sincronizar(tenantId);
  const resumo = await fila.receberDaBusca(avisos);
  registrar(tenantId, { encontrados: avisos.length, resumo, falhas, detalhe });
  return { encontrados: avisos.length, resumo, falhas: falhas.length, detalhe: detalhe || null };
}

// Trava contra rodadas sobrepostas. Vale 110 s: cobre o prazo da rodada (50 s)
// com a última empresa terminando, e vence antes da próxima (a cada 120 s) se
// esta função cair no meio.
async function travar(): Promise<string | null> {
  try {
    return await rest('rpc/siimob_meta_sync_travar', {
      method: 'POST',
      body: JSON.stringify({ p_segundos: 110 })
    });
  } catch (e) {
    // 404: a função ainda não existe neste banco; segue sem trava, como era.
    if ((e as { status?: number })?.status === 404) return 'sem-trava';
    throw e;
  }
}
async function soltar(dono: string) {
  if (dono !== 'sem-trava')
    await rest('rpc/siimob_meta_sync_soltar', { method: 'POST', body: JSON.stringify({ p_dono: dono }) });
}

const handler = createHandler({
  syncTenant: sincronizarEmpresa,
  // A busca agendada (pg_cron) manda um token guardado no Vault do banco;
  // quem confere é o próprio banco, e só a chave de serviço pode perguntar.
  async cronOk(token: string) {
    return (
      (await rest('rpc/siimob_meta_cron_valido', {
        method: 'POST',
        body: JSON.stringify({ p_token: token })
      })) === true
    );
  },
  syncAll: () =>
    sincronizarTodas({
      travar,
      soltar,
      listar: async () =>
        ((await rest('siimob_meta_connections?select=tenant_id&order=tenant_id')) || []).map(
          (e: { tenant_id: string }) => e.tenant_id
        ),
      sincronizar: sincronizarEmpresa
    }),
  verifyToken: Deno.env.get('SIIMOB_META_VERIFY_TOKEN') || '',
  appSecret: Deno.env.get('SIIMOB_META_APP_SECRET') || '',
  internalKey: chave,
  // Só ids numéricos e motivos fixos (ver handler.mjs).
  log: (m: string) => console.warn(m),
  saveEvents: guardarAvisos,
  processEvents: fila.processarAvisos,
  async retryPending(tenantId: string) {
    // Avisos da empresa que falharam, e os sem empresa ainda (página escolhida
    // depois do aviso), dos últimos 7 dias, até 5 tentativas cada.
    const desde = new Date(Date.now() - 7 * 86400000).toISOString();
    const paginas = await rest(`siimob_meta_pages?tenant_id=eq.${tenantId}&select=page_id`);
    const ids = (paginas || [])
      .map((p: { page_id: string }) => p.page_id)
      .filter((x: string) => /^\d{1,32}$/.test(x));
    if (!ids.length) return {};
    const p = new URLSearchParams();
    p.set('page_id', `in.(${ids.join(',')})`);
    p.set('status', 'in.(recebido,erro,ignorado)');
    p.set('tentativas', 'lt.5');
    p.set('received_at', `gte.${desde}`);
    p.set('select', 'page_id,leadgen_id,form_id,status,tentativas');
    p.set('order', 'received_at.asc');
    p.set('limit', '50');
    const lista = await rest(`siimob_meta_webhook_events?${p}`);
    return processarLista(lista || []);
  },
  // Responde à Meta na hora; o processamento continua depois da resposta.
  defer(p: Promise<unknown>) {
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime;
    if (rt && typeof rt.waitUntil === 'function') rt.waitUntil(p);
  }
});

Deno.serve(handler);
