// ─── Fila de avisos da Meta e a busca de todas as empresas ──────────────────
// A busca agendada roda a cada 2 minutos. Ela perguntava ao banco um lead por
// vez (até 25 por formulário, quase sempre já conhecidos), regravava todos,
// atendia uma empresa depois da outra e escrevia uma linha de log por empresa
// por rodada (719 por dia dizendo "nada"). Aqui: uma consulta por página, grava
// só o que é novo, algumas empresas juntas e log só quando há o que contar.
//
// Sem Deno, sem rede e sem banco (testes/conectores/meta-avisos.test.mjs).

const LOTE = 100; // ids por consulta: o endereço cabe com folga
const MAX_TENTATIVAS = 5;

const chave = e => `${e.page_id}:${e.leadgen_id}`;
const pendente = l => ['recebido', 'erro'].includes(l.status) && (l.tentativas || 0) < MAX_TENTATIVAS;

/**
 * @param {{consultar:(pagina:string, leads:string[])=>Promise<any[]>,
 *          gravar:(avisos:any[])=>Promise<any>, processar:(lista:any[])=>Promise<any>}} d
 */
export function criarFilaAvisos({ consultar, gravar, processar }) {
  /** As linhas do banco para estes avisos, por página e em lotes. */
  async function conhecidos(avisos) {
    const porPagina = new Map();
    for (const a of avisos) {
      if (!porPagina.has(a.page_id)) porPagina.set(a.page_id, new Set());
      porPagina.get(a.page_id).add(a.leadgen_id);
    }
    const linhas = new Map();
    for (const [pagina, conjunto] of porPagina) {
      const ids = [...conjunto];
      for (let i = 0; i < ids.length; i += LOTE)
        for (const l of (await consultar(pagina, ids.slice(i, i + LOTE))) || []) linhas.set(chave(l), l);
    }
    return linhas;
  }
  const processarSeHouver = async lista => (lista.length ? await processar(lista) : {});

  return {
    /** Avisos do webhook, já guardados: só os que ainda não viraram lead. */
    async processarAvisos(avisos) {
      return processarSeHouver([...(await conhecidos(avisos)).values()].filter(pendente));
    },
    /** Leads achados na busca direta: grava os novos e processa o que falta. */
    async receberDaBusca(avisos) {
      if (!avisos.length) return {};
      const linhas = await conhecidos(avisos);
      const novos = [...new Map(avisos.map(a => [chave(a), a])).values()].filter(a => !linhas.has(chave(a)));
      if (novos.length) await gravar(novos);
      return processarSeHouver([...[...linhas.values()].filter(pendente), ...novos]);
    }
  };
}

/**
 * Log só quando há o que contar: lead processado, ou uma falha que apareceu,
 * mudou ou passou. A mesma falha a cada 2 minutos aparece uma vez (por
 * instância da função).
 */
export function criarRegistro(log) {
  const ultimo = new Map();
  return (tenant, { encontrados, resumo, falhas, detalhe }) => {
    const estado = [detalhe || '', ...falhas].join(',');
    const mudou = estado !== (ultimo.get(tenant) || '');
    ultimo.set(tenant, estado);
    if (!mudou && !Object.keys(resumo).length) return;
    log(
      `meta sincronizar tenant=${tenant}: ${encontrados} lead(s) na Meta, processados=${JSON.stringify(resumo)}` +
        `${detalhe ? ` (${detalhe})` : ''}${falhas.length ? ` falhas=${falhas.join(',')}` : ''}`
    );
  };
}

/**
 * Todas as empresas, algumas por vez, até o prazo. O começo gira a cada rodada:
 * se o prazo cortar o fim da lista, não são sempre as mesmas que ficam de fora.
 * @param {{listar:()=>Promise<string[]>, sincronizar:(t:string)=>Promise<any>,
 *          travar?:()=>Promise<string|null>, soltar?:(dono:string)=>Promise<any>,
 *          paralelos?:number, prazo?:number, agora?:()=>number}} d
 *   travar: a senha da trava; nulo quando outra rodada ainda está andando
 */
export async function sincronizarTodas({
  listar,
  sincronizar,
  travar = async () => 'sem-trava',
  soltar = async () => {},
  paralelos = 4,
  prazo = 50000,
  agora = Date.now
}) {
  const inicio = agora();
  const dono = await travar();
  if (!dono) return { ocupado: true };
  const total = {};
  try {
    const lista = await listar();
    const giro = lista.length ? Math.floor(inicio / 120000) % lista.length : 0;
    const fila = [...lista.slice(giro), ...lista.slice(0, giro)];
    const trabalhar = async () => {
      while (fila.length && agora() - inicio < prazo) {
        const t = fila.shift();
        try {
          total[t] = await sincronizar(t);
        } catch {
          total[t] = { erro: true };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(paralelos, lista.length) }, trabalhar));
    for (const t of fila) total[t] = { adiada: true };
  } finally {
    // a trava tem validade: se não soltar, a próxima rodada assume
    await soltar(dono).catch(() => {});
  }
  return total;
}
