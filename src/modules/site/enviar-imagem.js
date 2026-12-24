// @ts-check
// ─── Enviar imagem para o site ───────────────────────────────────────────────
// Banner, capa, imagem no meio do blog e do manual: tudo vai para o bucket
// público "site", com a chave do superadmin.

/**
 * @param {File} arq @param {string} pasta @param {{url: string, chave: string}} acesso
 * @returns {Promise<string>} o endereço público. Falha com a frase para a tela.
 */
export async function enviarImagem(arq, pasta, acesso) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(arq.type))
    throw new Error('Envie uma imagem PNG, JPG, WebP ou GIF.');
  if (arq.size > 5 * 1024 * 1024)
    throw new Error(`Imagem grande demais (${(arq.size / 1048576).toFixed(1)} MB). O limite é 5 MB.`);
  const nome = `${pasta}/${Date.now()}-${arq.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-')}`;
  const r = await fetch(`${acesso.url}/storage/v1/object/site/${nome}`, {
    method: 'POST',
    headers: {
      apikey: acesso.chave,
      Authorization: `Bearer ${acesso.chave}`,
      'Content-Type': arq.type,
      'x-upsert': 'true'
    },
    body: arq
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(
      'Não consegui enviar a imagem: ' +
        (/Bucket not found/i.test(t) ? 'o bucket "site" não existe (rode o SQL do site)' : 'HTTP ' + r.status)
    );
  }
  return `${acesso.url}/storage/v1/object/public/site/${nome}`;
}
