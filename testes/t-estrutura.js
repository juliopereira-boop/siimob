// O código separado em pastas, e que continue assim.
//
// O PEDIDO DO DONO
//   "quero tudo separadinho bonitinho como algo profissional, nao so em
//    configurações mas no sistema em geral e a partir de agora faça sempre assim"
//
// Configurações já teve 5.700 linhas num arquivo só, e o Repasse, 6.900. Ninguém
// decidiu isso: foi uma tela de cada vez, sempre no main.js. Este teste é a
// decisão escrita: tela nova é arquivo novo, na pasta que o endereço dela diz.
const fs = require('fs');
const path = require('path');
const { RAIZ, lerFonte, arquivosDaTela } = require('./fonte');
const { checa, resumo } = require('./comum');

const LIMITE = 1000;
// Telas sem sub-telas que passam um pouco. A lista só diminui.
const EXCECOES = { 'src/pages/geral/main.js': 1100 };

const linhas = f => lerFonte(f).split('\n').length;
const andar = dir =>
  fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap(e => {
    const f = path.join(dir, e.name);
    return e.isDirectory() ? andar(f) : f.endsWith('.js') ? [f] : [];
  });

const telas = fs.readdirSync(path.join(RAIZ, 'src/pages'));
const todos = andar('src/pages');

console.log('== NENHUM ARQUIVO DE TELA VOLTA A SER UM GIGANTE ==');
const grandes = todos.filter(f => linhas(f) > (EXCECOES[f] || LIMITE));
checa(
  `todo arquivo de src/pages tem até ${LIMITE} linhas`,
  grandes.length === 0,
  grandes.map(f => `${f} (${linhas(f)}): separe a tela nova em telas/<endereço>.js`).join('; ')
);

console.log('\n== TODO ARQUIVO DA PASTA É CARREGADO ==');
// As ações de um arquivo só existem se alguém o importa: esquecido, o botão
// aparece na tela e não faz nada.
const vivos = new Set(
  telas.flatMap(t => (fs.existsSync(path.join(RAIZ, 'src/pages', t, 'main.js')) ? arquivosDaTela(t) : []))
);
const orfaos = todos.filter(f => /\/telas\//.test(f) && !vivos.has(f));
checa('nenhum arquivo de telas/ ficou sem import', orfaos.length === 0, orfaos.join(', '));

console.log('\n== A PARTIDA FICA NO main.js ==');
// Sub-tela que importa o main.js amarra tudo de novo num nó só.
const voltam = todos.filter(f => /\/telas\//.test(f) && /from '(?:\.\.?\/)+main\.js'/.test(lerFonte(f)));
checa('nenhuma sub-tela importa o main.js', voltam.length === 0, voltam.join(', '));

process.exit(resumo([]) ? 1 : 0);
