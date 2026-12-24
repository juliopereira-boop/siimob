// Venda avulsa: a regra ligada em Configurações Gerais, o botão e a janela.
const { palco } = require('../../ferramentas/palco');
palco('venda', async ({ abrir, foto, calmo, sql }) => {
  sql(
    `insert into a1_config (tenant_id, key, value) select id, 'geral', '{"criar_venda_avulsa":true}' from a1_tenants where slug = 'vilanova'
     on conflict (tenant_id, key) do update set value = excluded.value`
  );
  const p = await abrir('comercial', { tela: { width: 1480, height: 1000 } });
  await calmo(p);
  await foto(p, 'criar-venda-avulsa-1', { altura: 520, marcas: ['#btn-venda-avulsa'] });
  await p.click('#btn-venda-avulsa');
  await p.fill('#va-nome', 'Vicente Marinho');
  await p.fill('#va-cpf', '529.982.247-25');
  await p
    .selectOption('#va-empr', { label: 'Jardim das Dunas' })
    .catch(() => p.selectOption('#va-empr', { index: 1 }));
  await p.fill('#va-unidade', 'B1-104');
  await p.locator('#va-valor').pressSequentially('21500000');
  await p.selectOption('#va-corretor', { index: 1 });
  await calmo(p);
  await foto(p, 'criar-venda-avulsa-2', {
    de: '#modal-venda-avulsa .modal',
    folga: 26,
    marcas: ['va-nome', 'va-cpf', 'va-empr', 'va-unidade', 'va-valor', 'va-corretor'].map((id, i) => ({
      em: p.locator('#' + id).locator('xpath=..'),
      n: i + 1
    }))
  });
  await p.click('#va-salvar');
  await p.waitForSelector('#modal-dossie:not(.hidden)');
  await calmo(p);
  console.log(
    (await p.locator('#dos-titulo').innerText()) + ' | ' + (await p.locator('#dos-sub').innerText())
  );
});
