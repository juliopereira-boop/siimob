// ─── Junta os artigos e confere tudo antes de publicar ───────────────────────
//
// Lê manual/categorias.json e manual/artigos/**.md e grava
// public/manual-conteudo.json, o arquivo que o superadmin importa. Artigo com
// link quebrado, imagem que não existe ou cabeçalho incompleto reprova aqui, e
// não na frente do cliente.
//
//   node manual/ferramentas/pacote.js            grava
//   node manual/ferramentas/pacote.js --conferir só confere (é o que o teste roda)
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..', '..');
const SAIDA = path.join(RAIZ, 'public', 'manual-conteudo.json');
const ENDERECO = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CAMPOS = { titulo: 'titulo', resumo: 'resumo', grupo: 'grupo', busca: 'termos', ordem: 'ordem' };

function lerArtigo(arquivo) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(fs.readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n'));
  if (!m) throw new Error('falta o cabeçalho entre ---');
  const a = { slug: path.basename(arquivo, '.md') };
  for (const linha of m[1].split('\n')) {
    const [, chave, valor] = /^(\w+):\s*(.*)$/.exec(linha) || [];
    if (!CAMPOS[chave]) throw new Error(`linha de cabeçalho estranha: ${linha}`);
    a[CAMPOS[chave]] = chave === 'ordem' ? Number(valor) : valor.trim().replace(/^(["'])(.*)\1$/, '$2');
  }
  a.conteudo = m[2].trim();
  return a;
}

function montar(raiz = RAIZ) {
  const erros = [];
  const categorias = JSON.parse(fs.readFileSync(path.join(raiz, 'manual', 'categorias.json'), 'utf8')).map(
    (c, i) => {
      const pasta = path.join(raiz, 'manual', 'artigos', c.slug);
      const artigos = (fs.existsSync(pasta) ? fs.readdirSync(pasta) : [])
        .filter(f => f.endsWith('.md'))
        .flatMap(f => {
          try {
            return [lerArtigo(path.join(pasta, f))];
          } catch (e) {
            erros.push(`${c.slug}/${f}: ${e.message}`);
            return [];
          }
        })
        .sort((a, b) => a.ordem - b.ordem || a.slug.localeCompare(b.slug));
      return { ...c, ordem: (i + 1) * 10, artigos };
    }
  );

  const enderecos = new Set(categorias.flatMap(c => [c.slug, ...c.artigos.map(a => `${c.slug}/${a.slug}`)]));
  for (const c of categorias) {
    if (!c.artigos.length) erros.push(`${c.slug}: categoria sem artigo`);
    for (const a of c.artigos) {
      const diz = msg => erros.push(`${c.slug}/${a.slug}: ${msg}`);
      if (!ENDERECO.test(a.slug)) diz('nome de arquivo só com letras minúsculas, números e hífen');
      for (const k of ['titulo', 'resumo', 'grupo', 'termos'])
        if (!a[k]) diz(`falta ${k === 'termos' ? 'busca' : k}`);
      if (!Number.isFinite(a.ordem)) diz('ordem precisa ser número');
      const imagens = [...a.conteudo.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)];
      if (!imagens.length) diz('sem imagem');
      for (const [, legenda, url] of imagens) {
        if (!url.startsWith('/images/manual/')) diz(`imagem fora do manual: ${url}`);
        else if (!fs.existsSync(path.join(raiz, 'public', url))) diz(`imagem não existe: ${url}`);
        if (legenda.trim().length < 8) diz(`imagem sem legenda: ${url}`);
      }
      for (const [, url] of a.conteudo.matchAll(/(?<!!)\[[^\]]+\]\(([^)\s]+)\)/g)) {
        const m = /^\/manual\/?([^#?]*)/.exec(url);
        if (m && m[1] && !enderecos.has(m[1].replace(/\/$/, ''))) diz(`link quebrado: ${url}`);
      }
      if (/^\s*\|/m.test(a.conteudo)) diz('tabela não é desenhada pelo manual: use lista');
      if (/^# /m.test(a.conteudo)) diz('título com um # só: use ##');
      if (/—/.test(a.titulo + a.resumo + a.conteudo)) diz('travessão no texto');
      if (/\p{Extended_Pictographic}/u.test(a.conteudo)) diz('emoji no texto');
      if (/<[a-z/][^>]*>/i.test(a.conteudo)) diz('HTML no texto');
      if (/supabase|postgres|\brls\b|\bjson\b|edge function|a1_/i.test(a.conteudo))
        diz('termo técnico no texto');
    }
  }

  // Imagem que artigo nenhum usa é peso morto no site.
  const usadas = new Set(
    categorias.flatMap(c =>
      c.artigos.flatMap(a => [...a.conteudo.matchAll(/\((\/images\/manual\/[^)\s]+)\)/g)].map(m => m[1]))
    )
  );
  const base = path.join(raiz, 'public', 'images', 'manual');
  const sobras = (fs.existsSync(base) ? fs.readdirSync(base, { recursive: true }) : [])
    .map(String)
    .filter(f => /\.\w+$/.test(f) && !usadas.has('/images/manual/' + f.split(path.sep).join('/')));
  return { categorias, erros, sobras };
}

module.exports = { montar, SAIDA };

if (require.main === module) {
  const { categorias, erros, sobras } = montar();
  const total = categorias.reduce((n, c) => n + c.artigos.length, 0);
  erros.forEach(e => console.log('✗ ' + e));
  sobras.forEach(s => console.log('imagem sem uso: ' + s));
  console.log(categorias.map(c => `${c.slug} ${c.artigos.length}`).join(', '));
  if (erros.length) {
    console.log(`${total} artigos, ${erros.length} problemas. Nada foi gravado.`);
    if (!process.argv.includes('--mesmo-assim')) process.exit(1);
  }
  if (!process.argv.includes('--conferir')) {
    fs.writeFileSync(SAIDA, JSON.stringify({ categorias }) + '\n');
    console.log(
      `${total} artigos em ${path.relative(RAIZ, SAIDA)} (${Math.round(fs.statSync(SAIDA).size / 1024)} KB)`
    );
  }
}
