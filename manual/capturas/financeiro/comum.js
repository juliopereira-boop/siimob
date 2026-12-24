// Peças usadas pelos roteiros desta pasta. Rodar este arquivo sozinho não faz nada.

// Data e mês em português nos campos do navegador.
process.env.LANGUAGE = 'pt_BR';
const { palco } = require('../../ferramentas/palco');

// E-mail já confirmado: o lembrete de e-mail de recuperação não cobre a foto.
const SEM_LEMBRETE = `insert into a1_acesso (tenant_id, cpf, email)
  select tenant_id, cpf, coalesce(email, 'equipe@vilanova.exemplo.com') from a1_users on conflict do nothing`;

// A caixa um pouco para a esquerda: o número do passo não cobre o rótulo.
const afastar = l => {
  const boundingBox = async () => {
    const b = await l.boundingBox();
    return { x: b.x - 7, y: b.y + 1, width: b.width + 9, height: b.height };
  };
  return { boundingBox, count: async () => 1, nth: () => ({ isVisible: async () => true, boundingBox }) };
};

const pecas = {
  afastar,
  campo: (p, sel) => afastar(p.locator('label', { has: p.locator(sel) }).first()),
  bloco: (p, titulo) => p.locator('.lc-bloco', { has: p.locator('h3', { hasText: titulo }) }),
  linha: (p, ...textos) =>
    textos.reduce((l, t) => l.filter({ hasText: t }), p.locator('#lc-conteudo tbody tr')).first(),
  ok: p => p.locator('#lc-modal-ok'),
  semAviso: p => p.waitForFunction(() => !document.querySelector('.lc-toast')),
  buscar: async (p, t) => {
    await p.fill('#fn-f-busca', t);
    await p.waitForTimeout(500);
  }
};

/** @param {(c: any) => Promise<void>} roteiro */
module.exports = roteiro =>
  palco('financeiro', async c => {
    c.sql(SEM_LEMBRETE);
    // Sem o anel de foco no campo.
    const foto = async (p, nome, opc) => {
      await p.evaluate(() => /** @type {HTMLElement} */ (document.activeElement)?.blur());
      await c.foto(p, nome, opc);
    };
    await roteiro({ ...c, ...pecas, foto });
  });
