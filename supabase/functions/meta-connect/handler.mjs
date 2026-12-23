const enc = new TextEncoder();
const origin = 'https://siimob.com';
export const redirectUri = `${origin}/meta-callback.html`;
const appId = '29432161913068502';
const configId = '1549929046901619';
const requiredScopes = ['leads_retrieval', 'pages_show_list', 'pages_manage_metadata'];
const digest = async value =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(value))), x =>
    x.toString(16).padStart(2, '0')
  ).join('');
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin'
    }
  });
}

// Dependencies are server-side only, and are injected for isolated tests.
const FUNIL = /^[a-z0-9_-]{1,40}$/;
const pageOut = p => ({ id: p.id, name: p.name });

export function createHandler({
  context,
  insertState,
  consumeState,
  exchange,
  saveConnection,
  getStatus,
  getConnection,
  listPages,
  listForms,
  getSelectedPages,
  getSelectedForms,
  replacePages,
  replaceForms,
  listPagesWithTokens,
  subscribePage = async () => true,
  unsubscribePage = async () => true,
  recentLeads = async () => [],
  refreshLeads = () => {},
  retryPending = async () => ({}),
  setActive = async () => 'ok',
  pageOptions = async () => 'ok',
  disconnect = async () => 'ok',
  log = () => {},
  now = () => Date.now()
}) {
  // Liga cada página ao recebimento de leads (leadgen). Falha de uma não
  // derruba a outra; a tela mostra quais ficaram de fora.
  async function subscribe(pages) {
    const out = [];
    for (const p of pages) {
      let ok = false;
      try {
        ok = !!p.access_token && (await subscribePage(p.id, p.access_token)) === true;
      } catch {
        ok = false;
      }
      out.push({ id: p.id, recebendo: ok });
    }
    return out;
  }
  return async req => {
    if (req.headers.get('origin') !== origin) return json({ error: 'origin' }, 403);
    if (req.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-session-token',
          Vary: 'Origin'
        }
      });
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    const session = req.headers.get('x-session-token') || '';
    if (!session || session.length > 512) return json({ error: 'unauthorized' }, 401);
    let acao = '';
    try {
      const user = await context(session);
      if (!user || !/^[a-z0-9-]+$/.test(user.slug)) return json({ error: 'unauthorized' }, 403);
      let body;
      try {
        body = await req.json();
      } catch {
        return json({ error: 'invalid_request' }, 400);
      }
      acao = typeof body?.action === 'string' ? body.action.slice(0, 20) : '';
      // Pausa ou retoma o recebimento sem mexer na conexão.
      if (body.action === 'set_active') {
        if (typeof body.ativo !== 'boolean') return json({ error: 'invalid_request' }, 400);
        const r = await setActive(user.tenant_id, body.ativo);
        if (r === 'not_connected') return json({ error: 'not_connected' }, 409);
        if (r !== 'ok') return json({ error: 'invalid_request' }, 400);
        return json({ ok: true, ativo: body.ativo });
      }
      // Desliga as páginas do recebimento na Meta (o que der) e apaga o token.
      if (body.action === 'disconnect') {
        const connection = await getConnection(user.tenant_id);
        if (!connection) return json({ error: 'not_connected' }, 409);
        let desligadas = [];
        if (connection.access_token && listPagesWithTokens) {
          try {
            const escolhidas = new Set((await getSelectedPages(user.tenant_id)).map(p => p.page_id));
            for (const p of (await listPagesWithTokens(connection.access_token)).filter(p =>
              escolhidas.has(p.id)
            )) {
              let ok = false;
              try {
                ok = !!p.access_token && (await unsubscribePage(p.id, p.access_token)) === true;
              } catch {
                ok = false;
              }
              desligadas.push({ id: p.id, desligada: ok });
            }
          } catch (e) {
            log(`meta-connect disconnect: ${e?.message || e}`);
            desligadas = [];
          }
        }
        const r = await disconnect(user.tenant_id);
        if (r !== 'ok' && r !== 'not_connected') return json({ error: 'temporarily_unavailable' }, 503);
        return json({ ok: true, pages: desligadas });
      }
      if (body.action === 'page_options') {
        if (
          typeof body.page_id !== 'string' ||
          !/^\d{1,32}$/.test(body.page_id) ||
          typeof body.todos_formularios !== 'boolean'
        )
          return json({ error: 'invalid_request' }, 400);
        const r = await pageOptions(user.tenant_id, body.page_id, body.todos_formularios);
        if (r === 'page_not_selected') return json({ error: 'page_not_selected' }, 409);
        if (r !== 'ok') return json({ error: 'invalid_request' }, 400);
        return json({ ok: true });
      }
      if (body.action === 'status') return json(await getStatus(user.tenant_id));
      // Responde com o que já está no banco e busca na Meta em segundo plano: a
      // aba esperava até 9 s pela Meta para mostrar a mesma lista.
      if (body.action === 'leads') {
        const leads = await recentLeads(user.tenant_id);
        refreshLeads(user.tenant_id);
        return json({ leads });
      }
      if (body.action === 'reprocessar') return json({ resumo: await retryPending(user.tenant_id) });
      if (
        body.action === 'pages' ||
        body.action === 'save_pages' ||
        body.action === 'forms' ||
        body.action === 'save_forms' ||
        body.action === 'subscribe'
      ) {
        const connection = await getConnection(user.tenant_id);
        if (!connection || !connection.access_token) return json({ error: 'not_connected' }, 409);
        const expired = [connection.token_expires_at, connection.data_access_expires_at].some(
          v => v && new Date(v).getTime() <= now()
        );
        if (expired) return json({ error: 'reconnect' }, 409);
        if (
          body.action === 'save_pages' &&
          (!Array.isArray(body.page_ids) ||
            body.page_ids.length > 500 ||
            body.page_ids.some(id => typeof id !== 'string' || !/^\d{1,32}$/.test(id)) ||
            new Set(body.page_ids).size !== body.page_ids.length)
        )
          return json({ error: 'invalid_request' }, 400);
        if (body.action === 'forms' || body.action === 'save_forms') {
          if (typeof body.page_id !== 'string' || !/^\d{1,32}$/.test(body.page_id))
            return json({ error: 'invalid_request' }, 400);
          if (
            body.action === 'save_forms' &&
            (!Array.isArray(body.form_ids) ||
              body.form_ids.length > 500 ||
              body.form_ids.some(id => typeof id !== 'string' || !/^\d{1,32}$/.test(id)) ||
              new Set(body.form_ids).size !== body.form_ids.length)
          )
            return json({ error: 'invalid_request' }, 400);
          const funis =
            body.funis && typeof body.funis === 'object' && !Array.isArray(body.funis) ? body.funis : {};
          if (
            body.action === 'save_forms' &&
            Object.entries(funis).some(
              ([k, v]) =>
                !/^\d{1,32}$/.test(k) || (v !== null && v !== '' && (typeof v !== 'string' || !FUNIL.test(v)))
            )
          )
            return json({ error: 'invalid_request' }, 400);
          const selected = await getSelectedPages(user.tenant_id);
          if (!selected.some(p => p.page_id === body.page_id))
            return json({ error: 'page_not_selected' }, 403);
          const available = await listPages(connection.access_token);
          if (!available.some(p => p.id === body.page_id)) return json({ error: 'page_not_authorized' }, 403);
          const forms = await listForms(connection.access_token, body.page_id);
          if (body.action === 'forms') {
            const chosen = await getSelectedForms(user.tenant_id, body.page_id);
            const byForm = new Map(chosen.map(f => [f.form_id, f]));
            const availableIds = new Set(forms.map(f => f.id));
            return json({
              forms: forms.map(f => ({
                ...f,
                selected: byForm.has(f.id),
                funil: byForm.get(f.id)?.funil || null
              })),
              unavailable: chosen.filter(f => !availableIds.has(f.form_id)).length
            });
          }
          const byId = new Map(forms.map(f => [f.id, f]));
          if (!body.form_ids.every(id => byId.has(id))) return json({ error: 'form_not_authorized' }, 403);
          const result = await replaceForms(
            user.tenant_id,
            connection.connected_at,
            body.page_id,
            body.form_ids.map(id => ({ ...byId.get(id), funil: funis[id] || null }))
          );
          if (result === 'connection_changed' || result === 'page_not_selected')
            return json({ error: result }, 409);
          if (result !== 'ok') return json({ error: 'invalid_request' }, 400);
          return json({ ok: true });
        }
        const pages = await (
          (body.action === 'save_pages' || body.action === 'subscribe') && listPagesWithTokens
            ? listPagesWithTokens
            : listPages
        )(connection.access_token);
        if (body.action === 'subscribe') {
          const selected = new Set((await getSelectedPages(user.tenant_id)).map(p => p.page_id));
          return json({ pages: await subscribe(pages.filter(p => selected.has(p.id))) });
        }
        if (body.action === 'pages') {
          const selected = await getSelectedPages(user.tenant_id);
          const byPage = new Map(selected.map(p => [p.page_id, p]));
          const available = new Set(pages.map(p => p.id));
          return json({
            pages: pages.map(p => ({
              id: p.id,
              name: p.name,
              selected: byPage.has(p.id),
              todos_formularios: byPage.get(p.id)?.todos_formularios === true
            })),
            unavailable: selected.filter(p => !available.has(p.page_id)).length
          });
        }
        const byId = new Map(pages.map(p => [p.id, p]));
        if (!body.page_ids.every(id => byId.has(id))) return json({ error: 'page_not_authorized' }, 403);
        const result = await replacePages(
          user.tenant_id,
          connection.connected_at,
          body.page_ids.map(id => pageOut(byId.get(id)))
        );
        if (result === 'page_conflict') return json({ error: 'page_conflict' }, 409);
        if (result === 'connection_changed') return json({ error: 'connection_changed' }, 409);
        if (result !== 'ok') return json({ error: 'invalid_request' }, 400);
        return json({ ok: true, pages: await subscribe(body.page_ids.map(id => byId.get(id))) });
      }
      if (body.action === 'start') {
        const random = crypto.getRandomValues(new Uint8Array(32));
        const state = Array.from(random, x => x.toString(16).padStart(2, '0')).join('');
        await insertState({
          state_hash: await digest(state),
          session_hash: await digest(session),
          tenant_id: user.tenant_id,
          user_id: user.user_id,
          expires_at: new Date(now() + 10 * 60 * 1000).toISOString()
        });
        const url = new URL('https://www.facebook.com/v27.0/dialog/oauth');
        for (const [k, v] of Object.entries({
          client_id: appId,
          config_id: configId,
          redirect_uri: redirectUri,
          response_type: 'code',
          state
        }))
          url.searchParams.set(k, v);
        return json({ url: url.toString() });
      }
      if (body.action === 'complete') {
        if (
          typeof body.state !== 'string' ||
          !/^[0-9a-f]{64}$/.test(body.state) ||
          typeof body.code !== 'string' ||
          !body.code ||
          body.code.length > 4096
        )
          return json({ error: 'invalid_request' }, 400);
        const used = await consumeState({
          state_hash: await digest(body.state),
          session_hash: await digest(session),
          tenant_id: user.tenant_id,
          user_id: user.user_id,
          expires_after: new Date(now()).toISOString()
        });
        if (!used) return json({ error: 'expired_or_invalid_state' }, 403);
        const meta = await exchange(body.code, redirectUri);
        if (
          String(meta.app_id) !== appId ||
          meta.type !== 'USER' ||
          meta.is_valid !== true ||
          !meta.user_id ||
          typeof meta.access_token !== 'string' ||
          !meta.access_token ||
          !Array.isArray(meta.scopes) ||
          !requiredScopes.every(s => meta.scopes.includes(s)) ||
          (meta.expires_at && meta.expires_at * 1000 <= now()) ||
          (meta.data_access_expires_at && meta.data_access_expires_at * 1000 <= now())
        )
          return json({ error: 'invalid_meta_authorization' }, 400);
        const dateOrNull = n => (Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : null);
        await saveConnection({
          tenant_id: user.tenant_id,
          connected_by: user.user_id,
          meta_user_id: String(meta.user_id),
          access_token: meta.access_token,
          scopes: meta.scopes,
          token_expires_at: dateOrNull(meta.expires_at),
          data_access_expires_at: dateOrNull(meta.data_access_expires_at),
          connected_at: new Date(now()).toISOString()
        });
        return json({ ok: true, slug: user.slug });
      }
      return json({ error: 'invalid_request' }, 400);
    } catch (error) {
      if (error?.code === 'forms_permission') {
        log(`meta-connect ${acao}: forms_permission`);
        return json({ error: 'forms_permission' }, 403);
      }
      log(`meta-connect ${acao}: ${error?.message || error}`);
      return json({ error: 'temporarily_unavailable' }, 503);
    }
  };
}
