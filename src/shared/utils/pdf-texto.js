// ─── Ler o texto de um PDF ───────────────────────────────────────────────────
//
// POR QUE ESTE ARQUIVO EXISTE
// O Repasse carregava o pdf.js 3.11.174 de um servidor de terceiros em TODA
// abertura, para uma importação que quase ninguém usa no dia. Duas coisas ruins:
// aquela versão executa código escondido na fonte de um PDF malicioso
// (CVE-2024-4367), e um script de fora roda com a sessão do usuário. Agora a
// biblioteca é a atual, publicada junto com o sistema, e só desce quando alguém
// escolhe um arquivo: este módulo é importado com import(), nunca no topo.
//
// É a compilação "legacy" porque a comum exige navegador do ano, e o sistema é
// usado em computador de imobiliária.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import enderecoDoWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = enderecoDoWorker;

/** O texto das primeiras páginas, uma linha por página. */
export async function textoDoPdf(bytes, maxPaginas = 5) {
  // isEvalSupported já não existe nesta versão (ela não gera código a partir do
  // PDF). Fica escrito para que uma troca de versão não reabra a porta.
  const tarefa = pdfjs.getDocument({ data: bytes, isEvalSupported: false });
  try {
    const pdf = await tarefa.promise;
    let txt = '';
    for (let i = 1; i <= Math.min(pdf.numPages, maxPaginas); i++) {
      const pagina = await pdf.getPage(i);
      const tc = await pagina.getTextContent();
      txt += tc.items.map(x => x.str).join(' ') + '\n';
    }
    return txt;
  } finally {
    tarefa.destroy().catch(() => {});
  }
}
