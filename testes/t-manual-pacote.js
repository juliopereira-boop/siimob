// O conteúdo do manual: links, imagens, legendas e o pacote publicado.
//
// Link quebrado e imagem que não existe só apareceriam para o cliente, no meio de
// uma dúvida. E pacote desatualizado é pior: o superadmin importaria o texto velho
// achando que é o novo. Sem navegador.
const fs = require('fs');
const path = require('path');
const { montar, SAIDA } = require('../manual/ferramentas/pacote');
const { checa, resumo } = require('./comum');

const { categorias, erros, sobras } = montar();
const artigos = categorias.flatMap(c => c.artigos.map(a => ({ ...a, categoria: c.slug })));

checa(`os ${artigos.length} artigos passam na conferência`, !erros.length, '\n    ' + erros.join('\n    '));
checa('nenhuma imagem sem uso', !sobras.length, sobras.slice(0, 10).join(', '));
checa(
  'public/manual-conteudo.json é o que está em manual/artigos (rode node manual/ferramentas/pacote.js)',
  fs.existsSync(SAIDA) && fs.readFileSync(SAIDA, 'utf8') === JSON.stringify({ categorias }) + '\n'
);
const pesadas = artigos.flatMap(a =>
  [...a.conteudo.matchAll(/\((\/images\/manual\/[^)\s]+)\)/g)]
    .map(m => m[1])
    .filter(u => fs.statSync(path.join(__dirname, '..', 'public', u)).size > 300 * 1024)
);
checa('nenhuma imagem passa de 300 KB', !pesadas.length, pesadas.join(', '));
const titulos = artigos.map(a => a.categoria + '|' + a.titulo.toLowerCase());
const repetidos = titulos.filter((t, i) => titulos.indexOf(t) !== i);
checa('nenhum título repetido no mesmo assunto', !repetidos.length, repetidos.join(', '));

// Tela de Configurações sem artigo reprova. O manual ficou "completo" com 255 artigos
// e o Ciclo de Distribuição de fora, porque ninguém comparou a lista de telas com a de
// artigos. Tela nova entra em enderecos.js, e o artigo dela entra aqui.
const TELAS = {
  geral: 'configuracoes/definir-regras-gerais',
  wf: 'workflow/conhecer-o-editor-de-workflow',
  flags: 'configuracoes/criar-flags-de-etapa',
  doctypes: 'configuracoes/definir-tipos-de-documento',
  checklist: 'configuracoes/montar-checklist-operacional',
  comissao: 'configuracoes/configurar-comissao',
  'ciclo-pa': 'configuracoes/distribuir-pre-analises-entre-analistas',
  'regras-pa': 'configuracoes/definir-regras-da-pre-analise',
  perfis: 'configuracoes/criar-perfil-de-acesso',
  gestores: 'configuracoes/cadastrar-gestor',
  analistas: 'configuracoes/cadastrar-analista',
  corretores: 'configuracoes/cadastrar-corretor',
  precad: 'configuracoes/validar-corretores-por-link',
  coordenadores: 'configuracoes/cadastrar-coordenador',
  correspondentes: 'configuracoes/cadastrar-correspondente',
  seguranca: 'configuracoes/exigir-verificacao-em-duas-etapas',
  empreendimentos: 'configuracoes/cadastrar-empreendimento',
  regionais: 'configuracoes/cadastrar-regionais',
  imobiliarias: 'configuracoes/cadastrar-imobiliaria',
  despachantes: 'configuracoes/cadastrar-despachante',
  convenios: 'configuracoes/cadastrar-convenios-modalidades-e-agencias',
  modalidades: 'configuracoes/cadastrar-convenios-modalidades-e-agencias',
  agencias: 'configuracoes/cadastrar-convenios-modalidades-e-agencias',
  bancos: 'configuracoes/cadastrar-bancos-e-cartorios',
  cartorios: 'configuracoes/cadastrar-bancos-e-cartorios',
  'link-comprador': 'configuracoes/configurar-o-link-do-comprador',
  roleta: 'atendimento/configurar-a-roleta',
  integracoes: 'integracoes/conhecer-as-integracoes',
  integra: 'integracoes/consultar-o-registro-de-integracoes',
  excdef: 'configuracoes/excluir-definitivamente'
};
const enderecos = fs.readFileSync(path.join(__dirname, '../src/pages/configuracoes/enderecos.js'), 'utf8');
const bloco = enderecos.slice(enderecos.indexOf('const ENDERECOS'), enderecos.indexOf('};'));
const telas = [...bloco.matchAll(/^\s+'?([\w-]+)'?: '/gm)].map(m => m[1]);
const existe = new Set(artigos.map(a => `${a.categoria}/${a.slug}`));
const semArtigo = telas.filter(t => !existe.has(TELAS[t]));
checa(
  `cada uma das ${telas.length} telas de Configurações tem artigo`,
  telas.length > 25 && !semArtigo.length,
  'sem artigo: ' + semArtigo.join(', ')
);

process.exit(resumo([]) ? 1 : 0);
