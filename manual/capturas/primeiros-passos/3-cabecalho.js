// O cabeçalho: menus, busca geral, sino, agenda, lâmpada, dados protegidos, quadros e celular.
const { palco } = require('../../ferramentas/palco');
// Data e hora dos campos no formato brasileiro.
process.env.LANGUAGE = 'pt_BR';

palco('primeiros-passos', async ({ abrir, foto, calmo, sql }) => {
  // ── Cabeçalho ──────────────────────────────────────────────────────────────
  let p = await abrir('repasse/andamento');
  await foto(p, 'conhecer-o-cabecalho-1', {
    altura: 400,
    marcas: [
      { em: '#sb-lampada', n: 1 },
      { em: '.sb-busca', n: 2 },
      { em: '.sb-mods', n: 3 },
      { em: 'button[data-pop=agenda]', n: 4 },
      { em: 'button[data-pop=avisos]', n: 5 },
      { em: '.sb-pessoa', n: 6 },
      { em: '.sb-sub', n: 7 }
    ]
  });
  await p.click('#sb-avatar');
  await foto(p, 'conhecer-o-cabecalho-2', { de: ['#sb-pop', '.sb-pessoa'], folga: 24, marcas: ['#sb-pop'] });

  // ── Lâmpada ────────────────────────────────────────────────────────────────
  p = await abrir('geral');
  await foto(p, 'abrir-o-manual-de-uso-1', {
    de: { x: 0, y: 0, width: 760, height: 300 },
    folga: 0,
    marcas: ['#sb-lampada']
  });
  await p.click('#sb-lampada');
  await calmo(p, 500);
  await foto(p, 'abrir-o-manual-de-uso-2', {
    de: { x: 0, y: 0, width: 760, height: 300 },
    folga: 0,
    marcas: ['.sb-lampada-item']
  });

  // ── Busca geral ────────────────────────────────────────────────────────────
  p = await abrir('geral');
  await p.keyboard.press('Control+k');
  await p.waitForSelector('#sb-paleta:not([hidden])');
  await p.fill('#sb-paleta-campo', 'repasse');
  await foto(p, 'buscar-telas-e-processos-1', {
    de: '.sb-paleta-cx',
    folga: 40,
    marcas: ['#sb-paleta-campo']
  });
  await p.fill('#sb-paleta-campo', 'gabriela');
  await p.waitForSelector('.sb-paleta-item:has-text("Gabriela Reis")');
  await foto(p, 'buscar-telas-e-processos-2', {
    de: '.sb-paleta-cx',
    folga: 40,
    marcas: ['.sb-paleta-item:has-text("Gabriela Reis")']
  });
  await p.locator('.sb-paleta-item:has-text("Gabriela Reis")').click();
  await p.waitForURL(/abrir=/);
  await calmo(p, 1200);
  await foto(p, 'buscar-telas-e-processos-3');

  // ── Sino ───────────────────────────────────────────────────────────────────
  p = await abrir('geral');
  await p.click('button[data-pop=avisos]');
  await calmo(p, 700);
  await foto(p, 'ver-os-avisos-do-sino-1', {
    de: ['button[data-pop=avisos]', '#sb-pop'],
    folga: 26,
    marcas: ['button[data-pop=avisos]']
  });
  await p.locator('#sb-pop .sb-item').first().click();
  await calmo(p, 1200);
  await foto(p, 'ver-os-avisos-do-sino-2');

  // ── Agenda ─────────────────────────────────────────────────────────────────
  p = await abrir('geral');
  const agenda = { de: ['button[data-pop=agenda]', '#sb-pop'], folga: 26 };
  await p.click('button[data-pop=agenda]');
  await p.waitForSelector('#sb-agenda-corpo .sb-cal-d');
  await calmo(p, 500);
  await foto(p, 'usar-a-agenda-1', {
    ...agenda,
    marcas: [
      { em: 'button[data-pop=agenda]', n: 1 },
      { em: '[data-acao=a1AgendaNovo]', n: 2 }
    ]
  });
  await p.click('[data-acao=a1AgendaNovo]');
  await p.locator('.sb-ag-tipo button', { hasText: 'Compromisso' }).click();
  await p.fill('#ag-titulo', 'Vistoria do estande');
  await p.fill('#ag-hora', '17:30');
  await p.fill('#ag-local', 'Residencial Farol');
  await p.fill('#ag-obs', 'Levar a tabela de preços nova.');
  await foto(p, 'usar-a-agenda-2', {
    ...agenda,
    marcas: [
      { em: '.sb-ag-tipo', n: 1 },
      { em: '#ag-titulo', n: 2 },
      { em: '#ag-salvar', n: 3 }
    ]
  });
  await p.click('#ag-salvar');
  await p.waitForSelector('#sb-pop .sb-item:has-text("Vistoria do estande")');
  const novo = p.locator('#sb-pop .sb-item', { hasText: 'Vistoria do estande' });
  await p.locator('#sb-pop .sb-item', { hasText: 'Reunião com a equipe' }).locator('.sb-ag-check').click();
  await calmo(p, 800);
  await novo.scrollIntoViewIfNeeded();
  await foto(p, 'usar-a-agenda-3', {
    ...agenda,
    marcas: [
      { em: novo.locator('.sb-ag-check'), n: 1 },
      { em: novo.locator('.sb-ag-x'), n: 2 }
    ]
  });
  await novo.locator('.sb-ag-x').click();
  await novo.waitFor({ state: 'detached' });

  // ── Dados protegidos ───────────────────────────────────────────────────────
  p = await abrir('repasse/listagem');
  const linha = p.locator('table tbody tr').nth(2);
  const tabela = p.locator('table').first();
  const b = await tabela.boundingBox();
  const corte = { de: { x: b.x, y: b.y - 10, width: 900, height: 330 }, folga: 14 };
  await foto(p, 'ver-dados-protegidos-1', { ...corte, marcas: [linha.locator('td').nth(2)] });
  await linha.locator('.lgpd').first().hover();
  await foto(p, 'ver-dados-protegidos-2', { ...corte, marcas: [linha.locator('td').nth(2)] });

  // ── Celular ────────────────────────────────────────────────────────────────
  const cel = { width: 390, height: 800 };
  p = await abrir('geral', { tela: cel });
  await foto(p, 'usar-no-celular-1', {
    marcas: [
      { em: '.sb-mods', n: 1 },
      { em: '#sb-avatar', n: 2 }
    ]
  });
  p = await abrir('repasse/andamento', { tela: cel });
  await foto(p, 'usar-no-celular-2', { marcas: [p.locator('button', { hasText: /^Mover$/ }).first()] });
});
