// O que os roteiros da Locação repetem: abrir a linha certa, a janela e o recorte dela.
process.env.LANGUAGE = 'pt_BR'; // datas do navegador em português
exports.TELA = { tela: { width: 1480, height: 1000 } };
exports.M = '.lc-modal';
exports.linha = (p, texto) => p.locator('tr[data-id]', { hasText: texto }).first();
exports.acao = (p, nome) => p.locator(`.lc-modal [data-acao=${nome}]`).first();
/** O topo da janela, para não mostrar o que o passo não usa. */
exports.topo = async (p, altura) => {
  const m = await p.locator('.lc-modal').boundingBox();
  return { x: m.x, y: m.y, width: m.width, height: Math.min(altura, m.height) };
};
/** O ultimo grupo do formulário na tela. */
exports.rolar = async (p, sel) => p.locator(sel).evaluate(e => e.scrollIntoView({ block: 'center' }));
/** Marca o campo com o rótulo junto. */
exports.campo = (p, sel) => p.locator('label', { has: p.locator(sel) }).first();
