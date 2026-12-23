// ─── Google Agenda: a conexão pertence à sessão que começou ─────────────────
// Como era: o Google voltava direto para a função, que só tinha o "state" para
// saber de quem era. Quem começasse a conexão podia mandar o link do Google para
// outra pessoa: ela autorizava, e a agenda DELA ficava ligada na empresa dele.
//
// Como é: o Google volta para a função, que só devolve o navegador para a tela
// da ELIA. É a tela que conclui, com a sessão de quem está nela (googleComplete).
// O que fica no banco é o hash do código junto com a sessão: outra sessão, mesmo
// da mesma empresa, não conclui.
//
// Sem rede e sem banco aqui (testes/conectores/elia-google.test.mjs).

const NONCE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG = /^[a-z0-9-]{1,100}$/;

/** O state que vai ao Google: o código de uso único e a empresa (para a volta). */
export const montarState = (nonce, slug) => `${nonce}.${slug}`;

/** {nonce, slug} ou null. */
export function lerState(state) {
  const [nonce, slug, resto] = String(state || '').split('.');
  return resto === undefined && NONCE.test(nonce) && SLUG.test(slug || '') ? { nonce, slug } : null;
}

/** O que se guarda: o código só vale com a sessão que o pediu. */
export const seloDaSessao = (digest, nonce, sessao) => digest(`${nonce}:${sessao}`);

/**
 * Para onde a volta do Google leva o navegador. code e state vão no fragmento
 * (#), que o navegador não manda para servidor nenhum: não ficam em log.
 */
export function destinoDaVolta(url, origem) {
  const lido = lerState(url.searchParams.get('state'));
  const code = url.searchParams.get('code') || '';
  // empresa sempre de um texto validado: não vira redirecionamento aberto
  const destino = new URL(lido ? `/${lido.slug}/configuracoes/elia` : '/', origem);
  if (!lido || !code || code.length > 4096) destino.searchParams.set('elia_google', 'erro');
  else
    destino.hash = new URLSearchParams({
      google_code: code,
      google_state: url.searchParams.get('state')
    }).toString();
  return destino;
}
