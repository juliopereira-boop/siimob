// Quadros e listas, e importar planilha.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { palco } = require('../../ferramentas/palco');
process.env.LANGUAGE = 'pt_BR';

palco('primeiros-passos', async ({ abrir, foto, calmo, sql }) => {
  // ── Quadros e listas ───────────────────────────────────────────────────────
  let p = await abrir('crm');
  const cartao = p.locator('.lead-card', { hasText: 'Júlia Sampaio' });
  const destino = p.locator('.k-col-body').nth(3);
  await foto(p, 'trabalhar-com-quadros-e-listas-1', {
    altura: 620,
    marcas: [
      { em: '.sb-sub', n: 1 },
      { em: cartao, n: 2 }
    ]
  });
  await cartao.dragTo(destino, { targetPosition: { x: 60, y: 60 } });
  await calmo(p, 1200);
  await foto(p, 'trabalhar-com-quadros-e-listas-2', {
    altura: 620,
    marcas: [p.locator('.lead-card', { hasText: 'Júlia Sampaio' })]
  });
  if (sql(`select stage_name from a1_cases where client_name = 'Júlia Sampaio'`) !== 'Proposta')
    throw new Error('O cartão não mudou de etapa');
  p = await abrir('repasse/listagem');
  await foto(p, 'trabalhar-com-quadros-e-listas-3', {
    altura: 640,
    marcas: [
      { em: p.getByText('Filtrar', { exact: true }), n: 1 },
      { em: p.locator('select:visible', { hasText: 'Todas as etapas' }), n: 2 }
    ]
  });

  // ── Importar base ──────────────────────────────────────────────────────────
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-'));
  const planilha = path.join(pasta, 'base-de-processos.csv');
  const cpf = n => sql(`select demo.cpf(${n})`);
  fs.writeFileSync(
    planilha,
    [
      'Data da venda;Analista;Cidade;Construtora;Modalidade;Corretor;Coordenador;Cliente;CPF;Agência;Situação',
      `03/11/2026;Ingrid Lopes;São Luís;Capital;Imóvel na planta;Camila Rocha;Renata Moura;Yasmin Portela;${cpf(701)};0001 - Centro;Documentação`,
      `05/11/2026;Marcelo Pinho;São Luís;Capital;Imóvel novo;Diego Farias;Renata Moura;Ulisses Caldas;${cpf(702)};0001 - Centro;Documentação`,
      `12/11/2026;Ingrid Lopes;São José de Ribamar;Interior;Imóvel na planta;Valéria Simões;Paulo Siqueira;Wagner Prates;${cpf(703)};0003 - Cohama;Análise do banco`,
      `18/11/2026;Marcelo Pinho;São Luís;Capital;Imóvel usado;Larissa Mendes;Paulo Siqueira;Quitéria Maia;${cpf(704)};0002 - Renascença;Aguardando banco`,
      // Já está no Repasse; sem a coluna da unidade, a linha entra com aviso.
      `20/11/2026;Ingrid Lopes;São Luís;Capital;Imóvel na planta;Camila Rocha;Renata Moura;Paula Seabra;${sql(`select client_cpf from a1_cases where client_name = 'Paula Seabra' and module_key = 'repasse'`)};0001 - Centro;Documentação`
    ].join('\r\n')
  );
  p = await abrir('configuracoes', { tela: { width: 1480, height: 900 } });
  await p.locator('#cfg-card-importar').scrollIntoViewIfNeeded();
  // Só os três cartões: a faixa inteira tem muito vazio à direita.
  const ferramentas = async q => {
    const c = await q.locator('.cfg-grupo', { has: q.locator('#cfg-card-importar') }).boundingBox();
    return { x: c.x, y: c.y, width: 640, height: c.height };
  };
  await foto(p, 'importar-uma-planilha-1', {
    de: await ferramentas(p),
    folga: 16,
    marcas: ['#cfg-card-importar']
  });
  await p.click('#cfg-card-importar');
  await p.waitForURL('**/importar');
  await p.setInputFiles('#arq', planilha);
  await p.waitForSelector('#p-colunas:not(.hidden)');
  await p.setViewportSize({ width: 1180, height: 900 });
  await calmo(p, 500);
  await foto(p, 'importar-uma-planilha-2', {
    marcas: [
      { em: '#zona', n: 1 },
      { em: '#mapa', n: 2 },
      { em: '[data-acao=conferir]', n: 3 }
    ]
  });
  await p.click('[data-acao=conferir]');
  await p.waitForSelector('#p-importar:not(.hidden)');
  await p.setViewportSize({ width: 1180, height: 3300 });
  await calmo(p, 700);
  await foto(p, 'importar-uma-planilha-3', {
    de: ['#conf-corpo > div:nth-child(5)', '#conf-corpo > div:nth-child(7)'],
    folga: 14
  });
  await p.locator('#tb-etapas select').last().selectOption({ label: 'Análise do banco' });
  await foto(p, 'importar-uma-planilha-4', {
    de: ['#p-etapas', '#p-importar'],
    folga: 10,
    marcas: [
      { em: '#tb-etapas', n: 1 },
      { em: '#imp-avisos', n: 2 },
      { em: '#btn-importar', n: 3 }
    ]
  });
  await p.click('#btn-importar');
  await p.waitForSelector('text=Importação concluída');
  await foto(p, 'importar-uma-planilha-5', { de: '#p-importar', folga: 10 });
  fs.rmSync(pasta, { recursive: true });
});
