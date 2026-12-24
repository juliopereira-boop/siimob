// Peças usadas pelos roteiros desta pasta. Rodar este arquivo sozinho não faz nada.

/** Marca o campo com o rótulo junto, com o número fora do texto. */
const campo = (p, sel, n, dono = '.form-group, .dc-campo, .fg') => {
  const l = p.locator(dono, { has: p.locator(sel) }).last();
  const caixa = async () => {
    const b = await l.boundingBox();
    return { x: b.x - 9, y: b.y + 2, width: b.width + 14, height: b.height + 2 };
  };
  const em = { count: async () => 1, nth: () => ({ isVisible: async () => true, boundingBox: caixa }) };
  return { em, n };
};
const vista = v => `#cfg-view-${v}`;
const janela = m => `#modal-${m}-bg .modal`;
const topo = (p, sel) =>
  p.locator(sel).evaluate(e => [e, ...e.querySelectorAll('*')].forEach(x => (x.scrollTop = 0)));

module.exports = { campo, vista, janela, topo, tela: { width: 1240, height: 760 } };
