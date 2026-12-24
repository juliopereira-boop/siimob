// O que os roteiros de Integrações repetem: marca com folga e recorte por lados.
const caixas = async (p, sels) => {
  const c = [];
  for (const s of [].concat(sels))
    c.push(await (typeof s === 'string' ? p.locator(s) : s).first().boundingBox());
  return c;
};

// A marca com espaço à esquerda, para o número não cobrir o texto.
const solto = (p, sel, esq = 10) => {
  const eu = {
    count: async () => 1,
    nth: () => eu,
    isVisible: async () => true,
    boundingBox: async () => {
      const [b] = await caixas(p, sel);
      return { x: b.x - esq, y: b.y, width: b.width + esq + 2, height: b.height };
    }
  };
  return eu;
};

// O recorte que junta vários pontos, com a folga de cada lado (cima, lados, baixo).
const area = async (p, sels, cima = 12, lados = 12, baixo = cima) => {
  const c = await caixas(p, sels);
  const x = Math.max(0, Math.min(...c.map(b => b.x)) - lados);
  const y = Math.max(0, Math.min(...c.map(b => b.y)) - cima);
  return {
    x,
    y,
    width: Math.max(...c.map(b => b.x + b.width)) + lados - x,
    height: Math.max(...c.map(b => b.y + b.height)) + baixo - y
  };
};

module.exports = { solto, area };
