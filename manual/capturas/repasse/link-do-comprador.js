// O link do comprador de ponta a ponta: o gestor liga em Configurações, a equipe gera
// no processo e o comprador abre no celular. As fotos servem a dois artigos, e o
// roteiro falha se qualquer passo não acontecer de verdade no banco.
process.env.LANGUAGE = 'pt_BR';
const { palco } = require('../../ferramentas/palco');
const { renameSync } = require('fs');
const path = require('path');

palco('repasse', async ({ abrir, foto, calmo }) => {
  const TELA = { width: 1280, height: 1500 };
  // ── Configurações
  const c = await abrir('configuracoes/repasse/link-do-comprador', { tela: TELA });
  await c.locator('#lc-ligado').check();
  await c.fill('#lc-zap', '(98) 98900-1000');
  await foto(c, 'configurar-o-link-do-comprador-1', {
    de: '.lc-painel >> nth=0',
    marcas: [
      { em: '#lc-ligado', n: 1 },
      { em: '.lc-campo >> nth=0', n: 2 },
      { em: '.lc-campo >> nth=1', n: 3 }
    ]
  });
  await foto(c, 'configurar-o-link-do-comprador-2', { de: '.lc-painel >> nth=1' });
  for (const [i, v] of ['documentos', 'banco', 'banco', 'contrato', 'contrato'].entries())
    await c.locator('.lc-etapa select').nth(i).selectOption(v);
  await c.click('#lc-salvar');
  await c.locator('.toast', { hasText: 'salvo' }).waitFor();
  await c.locator('.toast').waitFor({ state: 'detached' });
  await foto(c, 'configurar-o-link-do-comprador-3', { de: ['.lc-painel >> nth=2', '.lc-rodape'] });

  // ── Processo
  const p = await abrir('repasse/andamento', { tela: { width: 1280, height: 1000 } });
  await p.locator('.k-card', { hasText: 'Clarice Pontes' }).first().locator('text=Gerenciar').click();
  const aba = p.locator('#modal-card-bg [data-mtab=link]');
  await aba.click();
  await p.locator('#lk-gerar').waitFor();
  await p.fill('#lk-recado', 'Pode mandar a foto dos documentos pelo WhatsApp.');
  await foto(p, 'enviar-o-link-do-comprador-1', {
    de: '#modal-card-bg .modal',
    marcas: [
      { em: aba, n: 1 },
      { em: '.lk-pend', n: 2 },
      { em: p.locator('#mc-body > .form-group', { has: p.locator('#lk-recado') }), n: 3 },
      { em: '#lk-gerar', n: 4 }
    ]
  });
  await p.click('#lk-gerar');
  await p.locator('#lk-url').waitFor();
  const link = await p.inputValue('#lk-url');
  await p.locator('.toast').waitFor({ state: 'detached' });
  await foto(p, 'enviar-o-link-do-comprador-2', {
    de: '#modal-card-bg .modal',
    marcas: ['[data-acao=lkCopiar]', '#lk-zap']
  });

  // ── O celular do comprador
  const destino = new URL(link);
  const b = await abrir(destino.pathname + destino.hash, {
    semSessao: true,
    tela: { width: 390, height: 844 }
  });
  await b.locator('#ac-entrar').waitFor();
  await foto(b, 'enviar-o-link-do-comprador-3', { altura: 520 });
  await b.fill('#ac-cpf', '0000');
  await b.click('#ac-btn');
  await b.locator('#ac-erro', { hasText: 'não conferem' }).waitFor();
  await b.fill('#ac-cpf', '0314');
  await b.click('#ac-btn');
  await b.locator('.ac-fases .atual').waitFor();
  await calmo(b);
  await foto(b, 'enviar-o-link-do-comprador-4', {});

  // ── A equipe vê que ele abriu, e cancela
  await p.click('#modal-card-bg [data-mtab=det]');
  await aba.click();
  await p.locator('#mc-body', { hasText: 'Aberto 1 vez' }).waitFor();
  await foto(p, 'enviar-o-link-do-comprador-5', {
    de: '#modal-card-bg .modal',
    marcas: ['#lk-salvar', '#lk-gerar', '#lk-cancelar']
  });
  await p.click('#lk-cancelar');
  await p.locator('#lk-url').waitFor({ state: 'detached' });
  await b.reload();
  await b.locator('#ac-recado', { hasText: 'não vale mais' }).waitFor();
  await p.click('#modal-card-bg [data-mtab=hist]');
  await p.locator('#mc-body', { hasText: 'Link do comprador cancelado' }).waitFor();

  // As fotos de Configurações moram na pasta da categoria do artigo.
  const de = path.join(__dirname, '../../../public/images/manual');
  for (const n of [1, 2, 3])
    renameSync(
      `${de}/repasse/configurar-o-link-do-comprador-${n}.webp`,
      `${de}/configuracoes/configurar-o-link-do-comprador-${n}.webp`
    );
});
