// Analistas, coordenadores e correspondentes.
const { palco } = require('../../ferramentas/palco');
const { campo, vista, janela, tela } = require('./comum');

palco('configuracoes', async ({ abrir, foto, calmo, sql }) => {
  const cpf = n => sql(`select demo.cpf(${n})`);

  // ── Correspondentes: empresa e usuário ──
  let p = await abrir('configuracoes/usuarios/correspondentes', { tela });
  await foto(p, 'cadastrar-correspondente-1', {
    de: vista('correspondentes'),
    marcas: ['#btn-nova-empresa']
  });
  await p.click('#btn-nova-empresa');
  await p.fill('#ce-f-name', 'Chave Certa Correspondente');
  await p.fill('#ce-f-cnpj', '00000900000100');
  await p.fill('#ce-f-email', 'mesa@chavecerta.exemplo.com');
  await p.fill('#ce-f-phone', '98900000901');
  await p.fill('#ce-f-regional', 'Interior');
  await p.fill('#ce-f-address', 'Rua do Sol, 45, São José de Ribamar - MA');
  await foto(p, 'cadastrar-correspondente-2', { de: janela('empresa'), marcas: ['#ce-save-btn'] });
  await p.click('#ce-save-btn');
  await calmo(p, 700);
  await p.click('#corr-tab-usuarios');
  await calmo(p, 500);
  await p.click('#btn-novo-usuario');
  await calmo(p, 600);
  await p.fill('#pt-f-name', 'Gustavo Arruda');
  await p.selectOption('#pt-f-empresa', { label: 'Chave Certa Correspondente' });
  await p.fill('#pt-f-cpf', cpf(98));
  await p.fill('#pt-f-email', 'gustavo@chavecerta.exemplo.com');
  await p.fill('#pt-f-phone', '98900000098');
  await p.fill('#pt-f-password', 'manual123');
  await p.locator('#pt-f-approved').check();
  await p.setViewportSize({ width: 1240, height: 900 });
  await p
    .locator('#modal-partner-bg .modal')
    .evaluate(e => e.querySelectorAll('*').forEach(x => (x.scrollTop = 0)));
  await foto(p, 'cadastrar-correspondente-3', {
    de: janela('partner'),
    marcas: [
      campo(p, '#pt-f-empresa', 1),
      campo(p, '#pt-f-password', 2),
      { em: p.locator('label', { has: p.locator('#pt-f-approved') }).last(), n: 3 }
    ]
  });
  await p.locator('#pt-analistas-label').scrollIntoViewIfNeeded();
  await foto(p, 'permissoes-do-correspondente-1', {
    de: ['#pt-gerente-label', '#pt-viz-geral-label', '#pt-analistas-label'],
    marcas: [
      { em: '#pt-gerente-label', n: 1 },
      { em: '#pt-viz-geral-label', n: 2 },
      { em: '#pt-analistas-label', n: 3 }
    ]
  });
  await p.locator('#modal-partner-bg [data-acao=coEtapasTodas][data-nivel=editar]').click();
  await p.locator('#pt-etapas-resumo').scrollIntoViewIfNeeded();
  await foto(p, 'permissoes-do-correspondente-2', { de: janela('partner'), marcas: ['#pt-etapas-list'] });
  await p.setViewportSize(tela);
  await p.click('#pt-save-btn');
  await calmo(p, 800);
  await foto(p, 'cadastrar-correspondente-4', {
    de: vista('correspondentes'),
    marcas: [p.locator('#pt-tbody tr', { hasText: 'Gustavo' })]
  });

  // ── Analistas ──
  p = await abrir('configuracoes/usuarios/analistas', { tela });
  await foto(p, 'cadastrar-analista-1', {
    de: vista('analistas'),
    marcas: ['[data-acao=openAnalista]:text("+ Novo analista")']
  });
  await p.click('[data-acao=openAnalista]:text("+ Novo analista")');
  await calmo(p);
  await p.selectOption('#analista-f-empresa', { label: 'Ponte Crédito Imobiliário' });
  await p.fill('#analista-f-name', 'Teresa Amaral');
  await p.fill('#analista-f-cpf', cpf(99));
  await p.fill('#analista-f-password', 'manual123');
  await p.fill('#analista-f-email', 'teresa@vilanova.exemplo.com');
  await p.fill('#analista-f-phone', '98900000099');
  await p.selectOption('#an-perfil', { label: 'Analista de crédito' });
  await p.setViewportSize({ width: 1240, height: 900 });
  await p.locator('#modal-analista-bg .modal-body').evaluate(e => (e.scrollTop = 0));
  await foto(p, 'cadastrar-analista-2', {
    de: janela('analista'),
    marcas: [campo(p, '#analista-f-empresa', 1), campo(p, '#analista-f-cpf', 2), campo(p, '#an-perfil', 3)]
  });
  await p.setViewportSize(tela);
  await p.click('#analista-save-btn');
  await calmo(p, 800);
  await foto(p, 'cadastrar-analista-3', {
    de: vista('analistas'),
    marcas: [p.locator('#analista-tbody tr', { hasText: 'Teresa' })]
  });

  // ── Coordenadores ──
  p = await abrir('configuracoes/usuarios/coordenadores', { tela });
  await foto(p, 'cadastrar-coordenador-1', {
    de: vista('coordenadores'),
    marcas: ['[data-acao=openCoordenador]:text("+ Novo coordenador")']
  });
  await p
    .locator('#coordenador-tbody tr', { hasText: 'Renata' })
    .getByRole('button', { name: 'Editar', exact: true })
    .click();
  await calmo(p, 500);
  await p.setViewportSize({ width: 1240, height: 940 });
  await foto(p, 'cadastrar-coordenador-2', {
    de: janela('coordenador'),
    marcas: [
      campo(p, '#coord-cpf', 1),
      campo(p, '#coord-senha', 2),
      { em: p.locator('label', { has: p.locator('#coord-ve-equipe') }).last(), n: 3 },
      { em: '#coord-corretores', n: 4 }
    ]
  });
});
