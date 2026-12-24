// ZapSign. https://docs.zapsign.com.br
// Uma chamada cria o documento, os signatários e dispara os e-mails.
import { Falha, acharPessoa, baixarPdf, base64, iguais, marca, passouDoPrazo, pedir } from './comum.mjs';

const BASE = {
  producao: 'https://api.zapsign.com.br/api/v1',
  teste: 'https://sandbox.api.zapsign.com.br/api/v1'
};
const PAPEL = {
  parte: 'Parte',
  comprador: 'Comprador',
  vendedor: 'Vendedor',
  locador: 'Locador',
  locatario: 'Locatário',
  fiador: 'Fiador',
  corretor: 'Corretor de imóveis',
  representante: 'Representante legal',
  testemunha: 'Testemunha'
};

const chamar = async (con, caminho, metodo = 'GET', dados) => {
  try {
    return await pedir(`${BASE[con.ambiente]}${caminho}`, {
      metodo,
      cabecalhos: { Authorization: `Bearer ${con.credencial.token}`, 'Content-Type': 'application/json' },
      corpo: dados && JSON.stringify(dados),
      prazo: 40000
    });
  } catch (e) {
    // Chave errada volta como 403 em parte das rotas.
    if (e.status === 403) throw new Falha('credencial_recusada', e.detalhe, 403);
    throw e;
  }
};

// Volta no documento quando fomos nós que cancelamos: não é recusa de ninguém.
const CANCELADO = 'Cancelado pela empresa';

export const zapsign = {
  async conectar(con, endereco) {
    const w = await chamar(con, '/user/company/webhook/', 'POST', {
      url: endereco,
      type: '',
      headers: [{ name: 'Authorization', value: `Bearer ${con.credencial.aviso_segredo}` }]
    });
    if (!w?.id) throw new Falha('provedor_fora', 'webhook sem número');
    return { ...con.credencial, aviso_id: w.id };
  },
  async desconectar(con) {
    if (con.credencial.aviso_id)
      await chamar(con, '/user/company/webhook/delete/', 'DELETE', { id: con.credencial.aviso_id });
  },

  async enviar(con, pedido, pdf, guardar) {
    const d = await chamar(con, '/docs/', 'POST', {
      name: pedido.titulo,
      base64_pdf: base64(pdf),
      external_id: pedido.id,
      lang: 'pt-br',
      date_limit_to_sign: String(pedido.prazo).slice(0, 10),
      signature_order_active: pedido.em_ordem,
      reminder_every_n_days: 3,
      allow_refuse_signature: true,
      signers: pedido.pessoas.map(p => ({
        name: p.nome,
        email: p.email,
        auth_mode: 'assinaturaTela-tokenEmail',
        send_automatic_email: true,
        order_group: pedido.em_ordem ? p.ordem : 1,
        qualification: PAPEL[p.papel] || PAPEL.parte,
        external_id: p.id,
        lock_email: true,
        lock_name: true,
        ...(pedido.mensagem && { custom_message: pedido.mensagem })
      }))
    });
    if (!d?.token) throw new Falha('sem_resposta');
    await guardar({ documento: d.token });
    return {
      externo: { documento: d.token },
      pessoas: pedido.pessoas.map((p, i) => {
        const s = (d.signers || []).find(x => x.external_id === p.id) || d.signers?.[i] || {};
        return { id: p.id, externo_id: s.token || null, link: s.sign_url || null };
      }),
      avisado: true
    };
  },

  async conferir(con, pedido, agora) {
    const d = await chamar(con, `/docs/${encodeURIComponent(pedido.externo.documento)}/`);
    const pessoas = [];
    for (const s of d?.signers || []) {
      const p = acharPessoa(pedido, s.token, s.email);
      if (!p) continue;
      if (s.status === 'signed') pessoas.push(marca(p, 'assinou', s.signed_at));
      else if (/^(refused|recusado)$/.test(s.status)) pessoas.push(marca(p, 'recusou'));
    }
    if (d?.status === 'signed') {
      const quando =
        pessoas
          .map(p => p.quando)
          .filter(Boolean)
          .sort()
          .pop() || null;
      return { situacao: 'assinada', pessoas, quando, pdf: d.signed_file || null };
    }
    if (/^(refused|recusado)$/.test(d?.status || '') || d?.rejected_reason)
      return d.rejected_reason === CANCELADO
        ? { situacao: 'cancelada', pessoas }
        : { situacao: 'recusada', pessoas, motivo: d.rejected_reason || '' };
    if (d?.deleted === true) return { situacao: 'cancelada', pessoas };
    // Vencido, o documento continua "pending". O prazo do provedor manda: pode
    // ter sido estendido por lá.
    if (d?.status === 'pending' && passouDoPrazo(d.date_limit_to_sign || pedido.prazo, agora))
      return { situacao: 'expirada', pessoas };
    return { situacao: 'enviada', pessoas };
  },
  baixar: (_con, _pedido, estado) => {
    if (!estado.pdf) throw new Falha('arquivo_indisponivel');
    return baixarPdf(estado.pdf);
  },
  async cancelar(con, pedido) {
    await chamar(con, '/refuse/', 'POST', {
      doc_token: pedido.externo.documento,
      rejected_reason: CANCELADO,
      notify_signer: true
    });
  },
  async lembrar(con, pedido) {
    await chamar(
      con,
      `/docs/${encodeURIComponent(pedido.externo.documento)}/resend-notifications-bulk/`,
      'POST',
      {}
    );
  },

  async aviso(texto, cabecalhos, segredo) {
    if (!(await iguais(cabecalhos.get('authorization'), `Bearer ${segredo}`))) return null;
    const c = JSON.parse(texto);
    return {
      id: c.external_id || null,
      externo: c.token || null,
      final: ['doc_signed', 'doc_refused', 'doc_deleted', 'doc_expired'].includes(c.event_type)
    };
  }
};
