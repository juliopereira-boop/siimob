// Pessoas e acesso: perfis, gestores, corretores, analistas, coordenadores,
// correspondentes, validação por link e verificação em duas etapas.
const { palco } = require('../../ferramentas/palco');
const { campo, vista, janela, topo, tela } = require('./comum');

const alta = { width: 1240, height: 1020 };

palco('configuracoes', async ({ abrir, foto, calmo, sql }) => {
  const cpf = n => sql(`select demo.cpf(${n})`);

  // ── Perfis ──
  let p = await abrir('configuracoes/usuarios/perfis', { tela });
  await foto(p, 'criar-perfil-de-acesso-1', {
    de: vista('perfis'),
    marcas: ['[data-acao=perfilAbrir]:text("+ Novo perfil")']
  });
  await p.click('[data-acao=perfilAbrir]:text("+ Novo perfil")');
  await p.fill('#perfil-nome', 'Plantonista');
  await p.fill('#perfil-desc', 'Atende no estande e acompanha as próprias reservas.');
  for (const c of ['ver_dashboard_lead', 'pa_ver', 'disp_ver', 'disp_reservar'])
    await p.locator(`.pf-perm[data-chave=${c}]`).check();
  await p.setViewportSize(alta);
  await p.locator('#modal-perfil-bg .modal-body').evaluate(e => (e.scrollTop = 0));
  await foto(p, 'criar-perfil-de-acesso-2', {
    de: janela('perfil'),
    marcas: [
      campo(p, '#perfil-nome', 1),
      { em: '#perfil-permissoes > *', n: 2 },
      { em: '[data-acao=perfilSalvar]', n: 3 }
    ]
  });
  await p.setViewportSize(tela);
  await p.click('[data-acao=perfilSalvar]');
  await calmo(p, 4200);
  await foto(p, 'criar-perfil-de-acesso-3', {
    de: vista('perfis'),
    marcas: [p.locator('#perfis-corpo tr', { hasText: 'Plantonista' })]
  });

  // ── As permissões, módulo a módulo ──
  await p.setViewportSize({ width: 1240, height: 2700 });
  await p
    .locator('#perfis-corpo tr', { hasText: 'Coordenador de vendas' })
    .getByRole('button', { name: 'Editar', exact: true })
    .click();
  await calmo(p, 500);
  const grupo = t => p.locator('#perfil-permissoes > *', { hasText: t }).first();
  await foto(p, 'entender-as-permissoes-1', {
    de: [grupo('Vale em todos os módulos'), grupo('Ver dashboard de Leads')],
    folga: 10
  });
  await foto(p, 'entender-as-permissoes-2', {
    de: [grupo('Criar pré-análise'), grupo('Editar proposta')],
    folga: 10
  });
  await foto(p, 'entender-as-permissoes-3', {
    de: [grupo('Criar processos'), grupo('Gerir o Financeiro')],
    folga: 10
  });

  // ── Gestores ──
  p = await abrir('configuracoes/usuarios/gestores', { tela });
  await foto(p, 'cadastrar-gestor-1', {
    de: vista('gestores'),
    marcas: ['[data-acao=openGestor]:text("+ Novo gestor")']
  });
  await p.click('[data-acao=openGestor]:text("+ Novo gestor")');
  await p.fill('#ge-name', 'Marina Castelo');
  await p.fill('#ge-cpf', cpf(95));
  await p.fill('#ge-email', 'marina@vilanova.exemplo.com');
  await p.fill('#ge-password', 'manual123');
  await p.locator('.ge-dashboard-perm').nth(3).check();
  await p.locator('.ge-dashboard-perm').nth(4).check();
  await p.setViewportSize(alta);
  await foto(p, 'cadastrar-gestor-2', {
    de: janela('gestor'),
    marcas: [campo(p, '#ge-cpf', 1), campo(p, '#ge-role', 2), campo(p, '#ge-dashboard-checks', 3)]
  });
  await p.setViewportSize(tela);
  await p.click('#ge-save-btn');
  await calmo(p, 700);
  await foto(p, 'cadastrar-gestor-3', {
    de: vista('gestores'),
    marcas: [p.locator('#gestor-tbody tr', { hasText: 'Marina' })]
  });

  // ── Corretores ──
  p = await abrir('configuracoes/usuarios/corretores', { tela });
  await foto(p, 'cadastrar-corretor-1', {
    de: vista('corretores'),
    marcas: ['[data-acao=openCorretor]:text("+ Novo corretor")']
  });
  await p.click('[data-acao=openCorretor]:text("+ Novo corretor")');
  await calmo(p);
  await p.fill('#co-name', 'Júlia Santana');
  await p.fill('#co-cpf', cpf(96));
  await p.fill('#co-email', 'julia@vilanova.exemplo.com');
  await p.fill('#co-phone', '98900000096');
  await p.fill('#co-password', 'manual123');
  await p.selectOption('#co-imob', { label: 'Horizonte Imobiliária' });
  await p.selectOption('#co-coordenador', { label: 'Renata Moura' });
  await p.selectOption('#co-perfil', { label: 'Corretor' });
  await p.setViewportSize({ width: 1240, height: 900 });
  await p.locator('#modal-corretor-bg .modal-body').evaluate(e => (e.scrollTop = 0));
  await foto(p, 'cadastrar-corretor-2', {
    de: janela('corretor'),
    marcas: [
      campo(p, '#co-cpf', 1),
      campo(p, '#co-password', 2),
      campo(p, '#co-coordenador', 3),
      campo(p, '#co-perfil', 4)
    ]
  });
  // Etapas: o clique abre, a foto mostra a lista com níveis diferentes.
  await p.locator('#modal-corretor-bg [data-acao=coEtapasTodas][data-nivel=ver]').click();
  for (const i of [0, 1, 2]) await p.locator('#co-etapas-list [data-alvo=editar]').nth(i).click();
  await p.locator('#co-etapas-resumo').scrollIntoViewIfNeeded();
  await foto(p, 'liberar-etapas-por-pessoa-1', {
    de: janela('corretor'),
    marcas: [
      { em: '#modal-corretor-bg [data-acao=coEtapasTodas][data-nivel=ver]', n: 1 },
      { em: '#co-etapas-list', n: 2 },
      { em: '#co-etapas-resumo', n: 3 }
    ]
  });
  await p.locator('#co-crm-limitar').check();
  await p.locator('#co-crm-limitar').scrollIntoViewIfNeeded();
  await foto(p, 'liberar-etapas-por-pessoa-2', {
    de: '#co-crm-etapas-area',
    marcas: [p.locator('label', { has: p.locator('#co-crm-limitar') })]
  });
  await p.locator('#co-crm-limitar').uncheck();
  await p.setViewportSize(tela);
  await p.click('#co-save-btn');
  await calmo(p, 800);
  await foto(p, 'cadastrar-corretor-3', {
    de: vista('corretores'),
    marcas: [p.locator('#corretor-tbody tr', { hasText: 'Júlia' })]
  });

  // ── Nova senha e desativação de uma pessoa ──
  await foto(p, 'redefinir-senha-de-uma-pessoa-1', {
    de: vista('corretores'),
    marcas: [
      p
        .locator('#corretor-tbody tr', { hasText: 'Diego Farias' })
        .getByRole('button', { name: 'Editar', exact: true })
    ]
  });
  await p
    .locator('#corretor-tbody tr', { hasText: 'Diego Farias' })
    .getByRole('button', { name: 'Editar', exact: true })
    .click();
  await calmo(p, 500);
  await p.fill('#co-password', 'nova-senha-1');
  await topo(p, janela('corretor'));
  await foto(p, 'redefinir-senha-de-uma-pessoa-2', {
    de: janela('corretor'),
    marcas: [campo(p, '#co-password', 1), { em: '#co-save-btn', n: 2 }]
  });
  await p.fill('#co-password', '');
  await p.locator('#co-active').uncheck();
  await topo(p, janela('corretor'));
  await foto(p, 'desativar-ou-excluir-uma-pessoa-1', {
    de: janela('corretor'),
    marcas: [p.locator('label', { has: p.locator('#co-active') }).last()]
  });
  await p.click('#co-save-btn');
  await calmo(p, 800);
  const diego = p.locator('#corretor-tbody tr', { hasText: 'Diego Farias' });
  await foto(p, 'desativar-ou-excluir-uma-pessoa-2', {
    de: vista('corretores'),
    marcas: [
      { em: diego.getByText('Inativo'), n: 1 },
      { em: diego.getByRole('button', { name: 'Excluir', exact: true }), n: 2 }
    ]
  });

  // ── Validação de corretores ──
  p = await abrir('configuracoes/usuarios/validacao-de-corretores', { tela });
  await p.click('#cfg-view-precad [data-acao=openPrecadLink]');
  await calmo(p);
  await p.selectOption('#pl-validade', '15');
  await p.selectOption('#pl-imob', { label: 'Horizonte Imobiliária' });
  await p.click('#pl-gerar-btn');
  await p.waitForSelector('#pl-url:visible');
  await foto(p, 'validar-corretores-por-link-1', {
    de: janela('precad'),
    marcas: [
      campo(p, '#pl-validade', 1),
      campo(p, '#pl-imob', 2),
      { em: '[data-acao=copiarPrecadLink]', n: 3 }
    ]
  });
  const link = await p.inputValue('#pl-url');
  await p.locator('#modal-precad-bg [data-acao=closeModal]').first().click();
  // O corretor, no celular dele.
  const c = await abrir(new URL(link).pathname + new URL(link).search, {
    semSessao: true,
    tela: { width: 620, height: 820 }
  });
  await c.fill('#f-nome', 'Vinícius Prates');
  await c.fill('#f-cpf', cpf(97));
  await c.fill('#f-fone', '98900000097');
  await c.fill('#f-email', 'vinicius@exemplo.com');
  await c.fill('#f-senha', 'manual123');
  await c.fill('#f-senha2', 'manual123');
  await foto(c, 'validar-corretores-por-link-2', { de: '#v-form' });
  await c.click('#btn-enviar');
  await c.waitForSelector('#v-ok:visible');
  p = await abrir('configuracoes/usuarios/validacao-de-corretores', { tela });
  const novo = p.locator('#precad-tbody tr', { hasText: 'Vinícius' });
  await foto(p, 'validar-corretores-por-link-3', {
    de: vista('precad'),
    marcas: [
      { em: novo.getByRole('button', { name: 'Validar', exact: true }), n: 1 },
      { em: novo.getByRole('button', { name: 'Recusar', exact: true }), n: 2 },
      { em: '#precad-links-tbody [data-acao]', n: 3 }
    ]
  });

  // ── Segurança de acesso ──
  p = await abrir('configuracoes/usuarios/seguranca', { tela: alta });
  await foto(p, 'exigir-verificacao-em-duas-etapas-1', {
    de: vista('seguranca'),
    marcas: [p.locator('label', { hasText: 'Obrigatória para gestores' })]
  });
  await p.locator('label', { hasText: 'Obrigatória para gestores' }).click();
  await calmo(p, 700);
  await foto(p, 'exigir-verificacao-em-duas-etapas-2', {
    de: vista('seguranca'),
    marcas: [p.getByText('Remover duas etapas').first()]
  });
});
