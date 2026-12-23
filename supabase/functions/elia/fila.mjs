// ─── A fila da ELIA: vários jobs por chamada ────────────────────────────────
// O agendador chama a cada 10 s. Um job por chamada dava 6 respostas por minuto
// para a plataforma inteira. Agora cada chamada trabalha até o prazo, com alguns
// jobs ao mesmo tempo.
//
// Execuções se sobrepõem, e isso é seguro: quem entrega o job é o banco
// (a1_elia_claim), um de cada vez, já marcado "running", um por empresa. O mesmo
// job nunca sai para duas execuções; o custo é o mesmo, só a espera diminui.
//
// Sem rede e sem banco aqui (testes/conectores/elia-fila.test.mjs).

/**
 * @param {{pegar:()=>Promise<any>, executar:(job:any)=>Promise<any>, primeiro?:any,
 *          prazo?:number, paralelos?:number, maximo?:number, agora?:()=>number,
 *          log?:(m:string)=>void}} d
 *   pegar     próximo job, ou vazio quando não há mais
 *   prazo     ms: depois dele não pega job novo (o que está rodando termina)
 *   maximo    jobs por chamada: trava contra um job que volte sempre à fila
 * @returns {Promise<number>} quantos jobs rodaram
 */
export async function processarFila({
  pegar,
  executar,
  primeiro = null,
  prazo = 40000,
  paralelos = 3,
  maximo = 60,
  agora = Date.now,
  log = () => {}
}) {
  const fim = agora() + prazo;
  let total = 0;
  async function trabalhar(job) {
    for (;;) {
      if (!job) {
        if (total >= maximo || agora() >= fim) return;
        try {
          job = await pegar();
        } catch {
          // banco fora do ar: a próxima chamada (10 s) tenta de novo
          log('elia: não foi possível ler a fila.');
          return;
        }
        if (!job) return;
      }
      total++;
      try {
        await executar(job);
      } catch {
        // O job fica "running" e o banco o encerra em 5 minutos. Os outros seguem.
        log('elia: um job não foi concluído.');
      }
      job = null;
    }
  }
  await Promise.all(
    Array.from({ length: Math.max(1, paralelos) }, (_, i) => trabalhar(i === 0 ? primeiro : null))
  );
  return total;
}
