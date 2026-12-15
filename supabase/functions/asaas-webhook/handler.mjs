// ─── asaas-webhook: avisos do Asaas sobre as cobranças dos clientes ─────────
//
// O Asaas manda um POST por evento, com o authToken cadastrado no cabeçalho
// asaas-access-token. Entrega "pelo menos uma vez": o banco grava o evento
// pelo id e ignora repetido (a1_cob_evento), e aplica na hora (fatura + régua).
//
// Respostas: 200 quando o evento ficou gravado (mesmo repetido, mesmo sem
// cliente conhecido: o erro fica no próprio evento para o superadmin ver);
// 401 token errado; 500 só quando o banco não gravou, para o Asaas reenviar.
// Cuidado: 15 falhas seguidas pausam a fila no Asaas.
//
// Sem rede e sem banco aqui: tudo injetado (testes/conectores/asaas-webhook.test.mjs).

const MAX_CORPO = 256 * 1024;

/** Comparação em tempo constante (não vaza quantos caracteres bateram). */
export function iguais(a, b) {
  const x = new TextEncoder().encode(String(a || ''));
  const y = new TextEncoder().encode(String(b || ''));
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] || 0) ^ (y[i] || 0);
  return dif === 0;
}

/**
 * @param {{token:string, registrar:(evento:any)=>Promise<any>, log?:(m:string)=>void}} d
 */
export function createHandler(d) {
  const log = d.log || (() => {});
  const json = (v, status = 200) =>
    new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });

  return async function handler(req) {
    if (req.method !== 'POST') return json({ erro: 'metodo' }, 405);
    const token = String(d.token || '');
    if (token.length < 32) return json({ erro: 'nao_configurado' }, 503);
    if (!iguais(req.headers.get('asaas-access-token') || '', token))
      return json({ erro: 'nao_autorizado' }, 401);

    const txt = await req.text();
    if (txt.length > MAX_CORPO) return json({ erro: 'grande_demais' }, 413);
    let ev;
    try {
      ev = JSON.parse(txt);
    } catch {
      return json({ erro: 'json_invalido' }, 400);
    }
    if (
      !ev ||
      typeof ev !== 'object' ||
      typeof ev.id !== 'string' ||
      !ev.id ||
      typeof ev.event !== 'string'
    ) {
      return json({ erro: 'evento_invalido' }, 400);
    }
    try {
      const r = await d.registrar(ev);
      if (r && r.erro) log(`asaas-webhook: ${ev.event} ${ev.id}: ${r.erro}`);
      return json({ ok: true, duplicado: !!(r && r.duplicado) });
    } catch (e) {
      log(`asaas-webhook: banco não gravou ${ev.id}: ${String((e && e.message) || e)}`);
      return json({ erro: 'falha' }, 500);
    }
  };
}
