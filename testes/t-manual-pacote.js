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

process.exit(resumo([]) ? 1 : 0);
