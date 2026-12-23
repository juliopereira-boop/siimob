// Carrega o index.ts de uma função no Node: troca Deno e fetch por falsos e
// devolve o que ela registrou em Deno.serve. Serve para testar a ligação das
// peças (a ELIA tem a lógica no index.ts), não só os .mjs.
// O Node 22 lê TypeScript simples direto. Um arquivo de teste por função: os
// módulos guardam as variáveis de ambiente quando carregam.

export async function carregarFuncao(nome, ambiente, rede) {
  let tratar;
  globalThis.Deno = {
    env: { get: k => ambiente[k] },
    serve: h => {
      tratar = h;
    }
  };
  globalThis.fetch = async (url, init = {}) => {
    if (!init.signal) throw new Error(`fetch sem prazo: ${url}`);
    return rede(new URL(url), init);
  };
  await import(`../../supabase/functions/${nome}/index.ts`);
  return tratar;
}

export const ok = (corpo, status = 200) =>
  new Response(corpo === undefined || status === 204 ? null : JSON.stringify(corpo), { status });
