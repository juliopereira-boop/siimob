// ─── assinaturas: contrato para Clicksign, DocuSign e ZapSign ────────────────
//
// Três entradas:
//   POST /                  a tela, com a sessão. Quem decide se pode é o banco
//                           (a1_assinatura_*), com o x-session-token repassado.
//   POST /webhook/{codigo}  o provedor avisando. Só marca "conferir": o estado
//                           gravado vem sempre de uma consulta nossa à API.
//   POST /agenda            o pg_cron, com código de uso único.
//
// O log leva número do pedido, provedor e código do erro. Nunca chave, nome,
// e-mail nem o endereço do aviso.
import { Falha, PDF_MAXIMO, aleatorio, ehPdf, sha256 } from './comum.mjs';
import { renovarEm } from './docusign.mjs';

const ORIGEM = 'https://siimob.com';
const MAXIMO = 1024 * 1024;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TEXTO_ERRO = { credencial_recusada: 'credencial_recusada', plano_sem_api: 'plano_sem_api' };

const responder = (corpo, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': ORIGEM,
      Vary: 'Origin'
    }
  });

/**
 * banco(fn, args, sessao?)  RPC com a chave de serviço; a sessão vai no cabeçalho
 * ler(caminho) / guardar(caminho, bytes)  o bucket case-documents
 * depois(promessa)  segue trabalhando depois da resposta
 */
export function createHandler({
  banco,
  ler,
  guardar,
  provedores,
  enderecoAviso,
  depois = () => {},
  agora = () => Date.now(),
  log = () => {}
}) {
  const adaptador = p => {
    if (!Object.hasOwn(provedores, p)) throw new Falha('provedor_invalido');
    return provedores[p];
  };

  // A conexão pronta para uso: a da DocuSign troca o acesso vencido sozinha.
  async function conexao(tenant, provedor, forcar = false) {
    const con = await banco('a1_assinatura_conexao', { p_tenant: tenant, p_provedor: provedor });
    if (!con) throw new Falha('conta_nao_conectada');
    const a = adaptador(provedor);
    if (a.renovar) {
      const nova = await comProblema(con, () => a.renovar(con, agora(), forcar));
      if (nova) {
        con.credencial = nova;
        await banco('a1_assinatura_credencial', {
          p_tenant: tenant,
          p_provedor: provedor,
          p_credencial: nova,
          p_renovar_em: renovarEm(agora())
        });
      }
    }
    return con;
  }
  // Chave recusada vira aviso no cartão do gestor, em vez de erro repetido.
  async function comProblema(con, fazer) {
    try {
      return await fazer();
    } catch (e) {
      if (TEXTO_ERRO[e.codigo])
        await banco('a1_assinatura_problema', {
          p_tenant: con.tenant_id,
          p_provedor: con.provedor,
          p_problema: TEXTO_ERRO[e.codigo]
        }).catch(() => {});
      throw e;
    }
  }

  /** Pergunta ao provedor, grava o que ele disse e busca o PDF assinado. */
  async function conferir(id) {
    let pedido;
    try {
      pedido = await banco('a1_assinatura_ler', { p_id: id });
      if (!pedido) return null;
      if (pedido.situacao !== 'enviada' && !(pedido.situacao === 'assinada' && !pedido.arquivo_assinado))
        return pedido;
      const con = await conexao(pedido.tenant_id, pedido.provedor);
      const a = adaptador(pedido.provedor);
      const estado = await comProblema(con, () => a.conferir(con, pedido, agora()));
      const dados = { ...estado };
      delete dados.pdf;
      const r = await banco('a1_assinatura_aplicar', { p_id: id, p: dados });
      if (r.falta_arquivo && estado.situacao === 'assinada') {
        // Primeiro a situação, depois o arquivo: se o PDF demorar a ficar
        // pronto, o contrato já está marcado e a agenda busca mais tarde.
        try {
          const bytes = await a.baixar(con, pedido, estado);
          const caminho = `${pedido.pasta}assinado_${id}.pdf`;
          await guardar(caminho, bytes);
          await banco('a1_assinatura_aplicar', { p_id: id, p: { ...dados, arquivo: caminho } });
        } catch (e) {
          log(`assinaturas pdf ${id}: ${e.codigo || 'falhou'}`);
        }
      }
      return r;
    } catch (e) {
      log(`assinaturas conferir ${id} ${pedido?.provedor || ''}: ${e.codigo || 'falhou'} ${e.status || ''}`);
      if (pedido) await banco('a1_assinatura_adiar', { p_id: id }).catch(() => {});
      throw e;
    }
  }

  const acoes = {
    // O que esta instalação oferece: a DocuSign depende da chave do SIIMOB.
    async estado(_c, s) {
      const contas = await banco('a1_assinatura_contas', {}, s);
      return { contas, docusign: provedores.docusign.pronto === true };
    },

    async conectar(c, s) {
      const provedor = c.provedor === 'clicksign' || c.provedor === 'zapsign' ? c.provedor : '';
      const token = String(c.token || '').trim();
      if (!provedor || !/^[\x21-\x7e]{16,300}$/.test(token)) throw new Falha('chave_invalida');
      const antiga = await banco('a1_assinatura_minha_conexao', { p_provedor: provedor }, s);
      const a = adaptador(provedor);
      const codigo = aleatorio(24);
      const con = {
        provedor,
        ambiente: c.ambiente === 'teste' ? 'teste' : 'producao',
        credencial: { token, aviso_segredo: aleatorio(32) }
      };
      // Criar o aviso é também a prova de que a chave funciona.
      con.credencial = await a.conectar(con, enderecoAviso(codigo));
      try {
        await banco(
          'a1_assinatura_conectar',
          {
            p_provedor: provedor,
            p_ambiente: con.ambiente,
            p_conta: `chave final ${token.slice(-4)}`,
            p_codigo: codigo,
            p_credencial: con.credencial
          },
          s
        );
      } catch (e) {
        await a.desconectar(con).catch(() => {});
        throw e;
      }
      if (antiga) await a.desconectar(antiga).catch(() => {});
      return { ok: true };
    },

    async docusign_iniciar(_c, s) {
      const estado = aleatorio(32);
      const url = provedores.docusign.autorizar(estado);
      await banco('a1_assinatura_oauth_abrir', { p_estado: await sha256(estado) }, s);
      return { url };
    },
    async docusign_concluir(c, s) {
      const estado = String(c.state || '');
      const codigo = String(c.code || '');
      if (!/^[0-9a-f]{64}$/.test(estado) || !codigo || codigo.length > 4000)
        throw new Falha('autorizacao_invalida');
      if (!(await banco('a1_assinatura_oauth_fechar', { p_estado: await sha256(estado) }, s)))
        throw new Falha('autorizacao_invalida');
      const { credencial, conta } = await provedores.docusign.concluir(codigo, agora());
      await banco(
        'a1_assinatura_conectar',
        {
          p_provedor: 'docusign',
          p_ambiente: provedores.docusign.ambiente,
          p_conta: conta || '',
          p_codigo: aleatorio(24),
          p_credencial: credencial,
          p_renovar_em: renovarEm(agora())
        },
        s
      );
      return { ok: true };
    },

    async desconectar(c, s) {
      const con = await banco('a1_assinatura_minha_conexao', { p_provedor: String(c.provedor || '') }, s);
      if (!con) return { ok: true };
      // Provedor fora do ar ou chave morta não prende a empresa à conta.
      await adaptador(con.provedor)
        .desconectar(con)
        .catch(() => {});
      return banco('a1_assinatura_desconectar', { p_provedor: con.provedor }, s);
    },

    async enviar(c, s) {
      const a = adaptador(String(c.provedor || ''));
      const dados = { ...c };
      delete dados.acao;
      const { id } = await banco('a1_assinatura_criar', { p: dados }, s);
      let enviado;
      let con;
      let pedido;
      try {
        pedido = await banco('a1_assinatura_ler', { p_id: id });
        const pdf = await ler(pedido.arquivo);
        if (!ehPdf(pdf)) throw new Falha('arquivo_nao_pdf');
        if (pdf.length > PDF_MAXIMO) throw new Falha('arquivo_grande');
        con = await conexao(pedido.tenant_id, pedido.provedor);
        enviado = await comProblema(con, () =>
          a.enviar(
            con,
            { ...pedido, agora: agora(), com_ancoras: c.origem === 'locacao' },
            pdf,
            externo => banco('a1_assinatura_externo', { p_id: id, p_externo: externo }),
            enderecoAviso(con.codigo)
          )
        );
        await banco('a1_assinatura_enviada', {
          p_id: id,
          p_externo: enviado.externo,
          p_pessoas: enviado.pessoas
        });
      } catch (e) {
        // Chegou ao provedor e não coube aqui: melhor cancelar lá do que ter
        // gente assinando um contrato que o sistema não acompanha.
        if (enviado) await a.cancelar(con, { ...pedido, externo: enviado.externo }).catch(() => {});
        await banco('a1_assinatura_falhou', {
          p_id: id,
          p_motivo: [e.codigo || 'falhou', e.detalhe].filter(Boolean).join(': ')
        }).catch(() => {});
        log(`assinaturas enviar ${id} ${c.provedor}: ${e.codigo || 'falhou'} ${e.status || ''}`);
        throw e;
      }
      return { ok: true, id, avisado: enviado.avisado };
    },

    async conferir(c, s) {
      const p = await autorizado(c, s);
      const espera = p.provedor === 'docusign' ? 16 * 60000 : 20000;
      if (p.conferido_em && agora() - Date.parse(p.conferido_em) < espera)
        return { ok: true, situacao: p.situacao, recente: true };
      const r = await conferir(p.id);
      return { ok: true, situacao: r?.situacao };
    },
    async lembrar(c, s) {
      const p = await autorizado(c, s);
      if (p.situacao !== 'enviada') throw new Falha('assinatura_encerrada');
      const pedido = await banco('a1_assinatura_ler', { p_id: p.id });
      const con = await conexao(pedido.tenant_id, pedido.provedor);
      await comProblema(con, () => adaptador(pedido.provedor).lembrar(con, pedido));
      return { ok: true };
    },
    async cancelar(c, s) {
      const p = await autorizado(c, s);
      if (p.situacao !== 'enviada') throw new Falha('assinatura_encerrada');
      const pedido = await banco('a1_assinatura_ler', { p_id: p.id });
      let fora = false;
      try {
        const con = await conexao(pedido.tenant_id, pedido.provedor);
        await comProblema(con, () => adaptador(pedido.provedor).cancelar(con, pedido));
      } catch (e) {
        // Conta desconectada ou documento que não existe mais: encerra aqui e
        // avisa que lá não foi mexido.
        if (['conta_nao_conectada', 'nao_encontrado', 'credencial_recusada'].includes(e.codigo)) fora = true;
        else if (e.codigo === 'recusado') {
          // Quase sempre: acabou de ser assinado. Mostra o que é verdade.
          const r = await conferir(p.id);
          if (r?.situacao !== 'enviada') return { ok: true, situacao: r?.situacao };
          throw e;
        } else throw e;
      }
      await banco('a1_assinatura_aplicar', {
        p_id: p.id,
        p: { situacao: 'cancelada', motivo: fora ? 'cancelada_so_aqui' : '' }
      });
      return { ok: true, situacao: 'cancelada', so_aqui: fora };
    }
  };
  async function autorizado(c, s) {
    if (!UUID.test(String(c.id || ''))) throw new Falha('dados_invalidos');
    return banco('a1_assinatura_autorizar', { p_id: c.id }, s);
  }

  async function aviso(req, url, codigo) {
    if (!/^[0-9a-f]{48}$/.test(codigo)) return responder({ erro: 'endereco_invalido' }, 404);
    const con = await banco('a1_assinatura_receptor', { p_codigo: codigo });
    if (!con) return responder({ erro: 'endereco_invalido' }, 404);
    const texto = await req.text();
    if (texto.length > MAXIMO) return responder({ erro: 'grande' }, 413);
    let a = null;
    try {
      a = await adaptador(con.provedor).aviso(texto, req.headers, con.segredo, url);
    } catch {
      return responder({ erro: 'dados_invalidos' }, 400);
    }
    if (!a) return responder({ erro: 'assinatura_invalida' }, 401);
    const r = await banco('a1_assinatura_aviso', {
      p_codigo: codigo,
      p_id: UUID.test(a.id || '') ? a.id : null,
      p_externo: a.externo ? String(a.externo).slice(0, 100) : null,
      p_final: a.final
    });
    // A Clicksign desiste em 5 segundos: responde já e confere em seguida.
    if (r.achou && r.agora) depois(conferir(r.id).catch(() => {}));
    return responder({ ok: true });
  }

  async function agenda() {
    const p = await banco('a1_assinatura_pendentes', { p_limite: 20 });
    const fila = [
      ...p.renovar.map(t => () => conexao(t, 'docusign', true)),
      ...p.conferir.map(id => () => conferir(id))
    ];
    let falhas = 0;
    const trabalhar = async () => {
      for (let f = fila.shift(); f; f = fila.shift()) await f().catch(() => falhas++);
    };
    await Promise.all([1, 2, 3, 4].map(trabalhar));
    if (falhas) log(`assinaturas agenda: ${falhas} falha(s)`);
  }

  return async req => {
    const url = new URL(req.url);
    const rota = url.pathname
      .replace(/^.*\/assinaturas(?=\/|$)/, '')
      .split('/')
      .filter(Boolean);
    try {
      if (rota[0] === 'webhook') {
        if (req.method !== 'POST') return responder({ erro: 'metodo' }, 405);
        return await aviso(req, url, rota[1] || '');
      }
      if (rota[0] === 'agenda') {
        if (req.method !== 'POST') return responder({ erro: 'metodo' }, 405);
        const cod = req.headers.get('x-assinatura-codigo') || '';
        if (!/^[0-9a-f]{48}$/.test(cod) || !(await banco('a1_assinatura_codigo_valido', { p_codigo: cod })))
          return responder({ erro: 'sem_permissao' }, 401);
        depois(agenda().catch(() => log('assinaturas agenda: falhou')));
        return responder({ ok: true }, 202);
      }
      if (req.headers.get('origin') !== ORIGEM) return responder({ erro: 'origem' }, 403);
      if (req.method === 'OPTIONS')
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': ORIGEM,
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-session-token',
            Vary: 'Origin'
          }
        });
      if (req.method !== 'POST') return responder({ erro: 'metodo' }, 405);
      const sessao = req.headers.get('x-session-token') || '';
      if (!sessao || sessao.length > 512) return responder({ erro: 'sem_permissao' }, 401);
      const texto = await req.text();
      if (texto.length > 64 * 1024) return responder({ erro: 'dados_invalidos' }, 413);
      let corpo;
      try {
        corpo = JSON.parse(texto);
      } catch {
        return responder({ erro: 'dados_invalidos' }, 400);
      }
      if (!corpo || typeof corpo !== 'object' || !Object.hasOwn(acoes, corpo.acao))
        return responder({ erro: 'dados_invalidos' }, 400);
      return responder(await acoes[corpo.acao](corpo, sessao));
    } catch (e) {
      if (e instanceof Falha)
        return responder({ erro: e.codigo, detalhe: e.detalhe }, e.codigo === 'sem_permissao' ? 403 : 422);
      log(`assinaturas: erro interno`);
      return responder({ erro: 'falha_interna' }, 500);
    }
  };
}
