// Clicksign, API v3 (Envelope). https://developers.clicksign.com
// Um envelope por contrato: rascunho, documento, signatários, requisitos
// (em que papel assina e como se autentica), ativação e notificação.
import { Falha, acharPessoa, baixarPdf, base64, fimDoDia, hmac, iguais, marca, pedir } from './comum.mjs';

const BASE = { producao: 'https://app.clicksign.com/api/v3', teste: 'https://sandbox.clicksign.com/api/v3' };
const TIPO = 'application/vnd.api+json';
const PAPEL = {
  parte: 'party',
  comprador: 'buyer',
  vendedor: 'seller',
  locador: 'lessor',
  locatario: 'lessee',
  fiador: 'surety',
  corretor: 'real_estate_broker',
  representante: 'legal_representative',
  testemunha: 'witness'
};
const EVENTOS = ['sign', 'refusal', 'cancel', 'deadline', 'close', 'auto_close', 'document_closed'];

const chamar = async (con, caminho, metodo = 'GET', dados, vez = 1) => {
  try {
    return await pedir(`${BASE[con.ambiente]}${caminho}`, {
      metodo,
      cabecalhos: { Authorization: con.credencial.token, Accept: TIPO, 'Content-Type': TIPO },
      corpo: dados && JSON.stringify({ data: dados })
    });
  } catch (e) {
    // Um contrato com muita gente passa das chamadas por 10 segundos: espera a
    // janela virar. O e-mail de aviso tem limite por minuto, aí não adianta.
    if (e.status === 429 && vez < 3 && !caminho.endsWith('/notifications')) {
      await new Promise(r => setTimeout(r, 5000));
      return chamar(con, caminho, metodo, dados, vez + 1);
    }
    // 503 é como a Clicksign diz que a conta não tem a API de envelopes.
    if (e.status === 503) throw new Falha('api_nao_liberada', e.detalhe, 503);
    throw e;
  }
};
const novo = async (con, caminho, type, attributes, relationships) => {
  const r = await chamar(con, caminho, 'POST', { type, attributes, ...(relationships && { relationships }) });
  if (!r?.data?.id) throw new Falha('provedor_fora');
  return r.data;
};

export const clicksign = {
  async conectar(con, endereco) {
    const w = await novo(con, '/webhooks', 'webhooks', {
      endpoint: endereco,
      status: 'active',
      events: EVENTOS
    });
    const segredo = w.attributes?.secret;
    // Sem o segredo não dá para saber se o aviso veio mesmo da Clicksign.
    if (!segredo) {
      await chamar(con, `/webhooks/${w.id}`, 'DELETE').catch(() => {});
      throw new Falha('provedor_fora', 'webhook sem segredo');
    }
    return { ...con.credencial, aviso_id: w.id, aviso_segredo: segredo };
  },
  async desconectar(con) {
    if (con.credencial.aviso_id) await chamar(con, `/webhooks/${con.credencial.aviso_id}`, 'DELETE');
  },

  async enviar(con, pedido, pdf, guardar) {
    const env = await novo(con, '/envelopes', 'envelopes', {
      name: pedido.titulo,
      locale: 'pt-BR',
      auto_close: true,
      remind_interval: 3,
      block_after_refusal: true,
      deadline_at: fimDoDia(pedido.prazo),
      default_subject: `Assinatura: ${pedido.titulo}`.slice(0, 100),
      ...(pedido.mensagem && { default_message: pedido.mensagem })
    });
    const base = `/envelopes/${env.id}`;
    await guardar({ envelope: env.id });
    let documento = null;
    try {
      const doc = await novo(con, `${base}/documents`, 'documents', {
        filename: `${pedido.titulo.replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim() || 'contrato'}.pdf`,
        content_base64: `data:application/pdf;base64,${base64(pdf)}`,
        metadata: { siimob: pedido.id }
      });
      documento = doc.id;
      await guardar({ documento });
      const pessoas = [];
      for (const p of pedido.pessoas) {
        const s = await novo(con, `${base}/signers`, 'signers', {
          name: p.nome,
          email: p.email,
          has_documentation: false,
          refusable: true,
          group: pedido.em_ordem ? p.ordem : 1,
          communicate_events: {
            signature_request: 'email',
            signature_reminder: 'email',
            document_signed: 'email'
          }
        });
        const rel = {
          document: { data: { type: 'documents', id: doc.id } },
          signer: { data: { type: 'signers', id: s.id } }
        };
        await novo(
          con,
          `${base}/requirements`,
          'requirements',
          { action: 'agree', role: PAPEL[p.papel] || 'party' },
          rel
        );
        await novo(
          con,
          `${base}/requirements`,
          'requirements',
          { action: 'provide_evidence', auth: 'email' },
          rel
        );
        pessoas.push({ id: p.id, externo_id: s.id });
      }
      await chamar(con, base, 'PATCH', { id: env.id, type: 'envelopes', attributes: { status: 'running' } });
      // Ativo e sem e-mail ainda é um pedido enviado: dá para lembrar depois.
      const avisado = await this.lembrar(con, { externo: { envelope: env.id } }).then(
        () => true,
        () => false
      );
      return { externo: { envelope: env.id, documento: doc.id }, pessoas, avisado };
    } catch (e) {
      // Rascunho se exclui; se a ativação chegou a valer, cancela. Só diz "não
      // foi" quando um dos dois confirmou.
      const desfeito = await chamar(con, base, 'DELETE')
        .catch(() => {
          if (!documento) throw e;
          return this.cancelar(con, { externo: { envelope: env.id, documento } });
        })
        .then(
          () => true,
          () => false
        );
      throw e.codigo === 'sem_resposta' && desfeito ? new Falha('provedor_fora') : e;
    }
  },

  async conferir(con, pedido) {
    const { envelope, documento } = pedido.externo;
    const caminho = `/envelopes/${envelope}/documents/${documento}`;
    const [doc, evs] = await Promise.all([chamar(con, caminho), this.eventos(con, caminho)]);
    const situ = doc?.data?.attributes?.status;
    const tem = n => evs.find(e => e.attributes?.name === n);
    const pessoas = [];
    let assinaram = 0;
    let recusa = null;
    for (const e of evs) {
      const { name, data, created } = e.attributes || {};
      const quando = e.attributes?.occurred_at || created;
      const p = acharPessoa(pedido, data?.signer?.key, data?.signer?.email);
      if (name === 'sign' && p && !pessoas.some(x => x.email === p.email)) {
        assinaram++;
        pessoas.push(marca(p, 'assinou', quando));
      }
      if (name === 'refusal') {
        const r = data?.refusal || {};
        recusa =
          [r.comment, ...(Array.isArray(r.reasons) ? r.reasons : [])].filter(Boolean).join('. ') ||
          'sem motivo';
        if (p) pessoas.push(marca(p, 'recusou', quando));
      }
    }
    const fim = tem('auto_close') || tem('document_closed') || tem('close');
    const base = { pessoas, quando: fim?.attributes?.occurred_at || null };
    if (recusa && situ !== 'closed') {
      // A Clicksign deixa o resto do pessoal assinando depois da recusa. Nos
      // outros dois provedores a recusa encerra; aqui encerramos nós.
      if (situ === 'running') await this.cancelar(con, pedido).catch(() => {});
      return { ...base, situacao: 'recusada', motivo: recusa };
    }
    if (situ === 'canceled') return { ...base, situacao: tem('deadline') ? 'expirada' : 'cancelada' };
    if (situ === 'closed') {
      // Encerrado no prazo ou à mão com gente faltando NÃO é contrato assinado.
      if (tem('auto_close') || assinaram >= pedido.pessoas.length)
        return { ...base, situacao: 'assinada', pdf: doc.data.links?.files?.signed || null };
      return { ...base, situacao: 'incompleta', motivo: recusa || '' };
    }
    return { ...base, situacao: 'enviada' };
  },
  async eventos(con, caminho) {
    const todos = [];
    for (let pagina = 1; pagina <= 10; pagina++) {
      const r = await chamar(con, `${caminho}/events?page%5Bsize%5D=50&page%5Bnumber%5D=${pagina}`);
      todos.push(...(r?.data || []));
      if ((r?.data || []).length < 50) break;
    }
    return todos;
  },
  baixar: (_con, _pedido, estado) => {
    if (!estado.pdf) throw new Falha('arquivo_indisponivel');
    // O link já é assinado: mandar a chave junto seria entregá-la a outro host.
    return baixarPdf(estado.pdf);
  },
  async cancelar(con, pedido) {
    const { envelope, documento } = pedido.externo;
    await chamar(con, `/envelopes/${envelope}/documents/${documento}`, 'PATCH', {
      id: documento,
      type: 'documents',
      attributes: { status: 'canceled' }
    });
  },
  async lembrar(con, pedido) {
    await novoSemId(con, `/envelopes/${pedido.externo.envelope}/notifications`);
  },

  async aviso(texto, cabecalhos, segredo) {
    const veio = String(cabecalhos.get('content-hmac') || '').replace(/^sha256=/, '');
    if (!(await iguais(veio, await hmac(texto, segredo)))) return null;
    const c = JSON.parse(texto);
    return {
      id: c.document?.metadata?.siimob || null,
      externo: c.document?.key || null,
      final: ['auto_close', 'document_closed', 'close', 'cancel', 'refusal', 'deadline'].includes(
        c.event?.name
      )
    };
  }
};
const novoSemId = (con, caminho) => chamar(con, caminho, 'POST', { type: 'notifications', attributes: {} });
