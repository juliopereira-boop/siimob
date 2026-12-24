// DocuSign, eSignature REST v2.1. https://developers.docusign.com
// Diferente dos outros dois, não há chave para colar: o gestor autoriza na
// página da DocuSign e ela devolve um código. O aplicativo é um só, do SIIMOB
// (DOCUSIGN_INTEGRATION_KEY e DOCUSIGN_SECRET_KEY); a conta é de cada empresa.
import { Falha, acharPessoa, baixarPdf, base64, marca, pedir } from './comum.mjs';

const LOGIN = { producao: 'https://account.docusign.com', teste: 'https://account-d.docusign.com' };
export const VOLTA = 'https://siimob.com/docusign-callback.html';
const DIA = 86400000;
// Âncoras que o gerador de contratos do SIIMOB imprime em branco no PDF.
const ancora = ordem => `[[ass${ordem}]]`;

// A autorização dura 30 dias e se renova inteira a cada uso (escopo extended).
export const renovarEm = agora => new Date(agora + 10 * DIA).toISOString();

export function criarDocusign({ chave, segredo, ambiente }) {
  const pronto = !!(chave && segredo);
  const token = async campos => {
    if (!pronto) throw new Falha('docusign_indisponivel');
    try {
      return await pedir(`${LOGIN[ambiente]}/oauth/token`, {
        metodo: 'POST',
        cabecalhos: {
          Authorization: `Basic ${btoa(`${chave}:${segredo}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        corpo: new URLSearchParams(campos).toString()
      });
    } catch (e) {
      // invalid_grant: a autorização venceu ou foi retirada na DocuSign.
      if (e.status === 400) throw new Falha('credencial_recusada', e.detalhe, 400);
      throw e;
    }
  };
  const chamar = (con, caminho, opcoes = {}) =>
    pedir(`${con.credencial.base}/restapi/v2.1/accounts/${con.credencial.conta_id}${caminho}`, {
      ...opcoes,
      cabecalhos: { Authorization: `Bearer ${con.credencial.acesso}`, 'Content-Type': 'application/json' },
      corpo: opcoes.dados && JSON.stringify(opcoes.dados),
      prazo: 40000
    });
  const comToken = (t, cred, agora) => {
    if (!t?.access_token || !t?.refresh_token) throw new Falha('credencial_recusada');
    return {
      ...cred,
      acesso: t.access_token,
      acesso_ate: agora + (Number(t.expires_in) || 3600) * 1000,
      renovar: t.refresh_token
    };
  };

  return {
    pronto,
    ambiente,
    autorizar(estado) {
      if (!pronto) throw new Falha('docusign_indisponivel');
      const u = new URL(`${LOGIN[ambiente]}/oauth/auth`);
      u.search = new URLSearchParams({
        response_type: 'code',
        scope: 'signature extended',
        client_id: chave,
        state: estado,
        redirect_uri: VOLTA
      }).toString();
      return u.toString();
    },
    async concluir(codigo, agora) {
      const t = await token({ grant_type: 'authorization_code', code: codigo });
      const cred = comToken(t, {}, agora);
      const eu = await pedir(`${LOGIN[ambiente]}/oauth/userinfo`, {
        cabecalhos: { Authorization: `Bearer ${cred.acesso}` }
      });
      const conta = (eu?.accounts || []).find(a => a.is_default) || eu?.accounts?.[0];
      // Este endereço recebe a chave em toda chamada: só o domínio deles serve.
      if (!conta || !/^https:\/\/[a-z0-9-]+\.docusign\.net$/.test(conta.base_uri || ''))
        throw new Falha('conta_nao_encontrada');
      if (!/^[0-9a-f-]{36}$/i.test(conta.account_id || '')) throw new Falha('conta_nao_encontrada');
      return {
        credencial: { ...cred, conta_id: conta.account_id, base: conta.base_uri },
        conta: conta.account_name
      };
    },
    /** Devolve a credencial nova quando precisou trocar, ou null. */
    async renovar(con, agora, forcar = false) {
      if (!forcar && (con.credencial.acesso_ate || 0) > agora + 5 * 60000) return null;
      const t = await token({ grant_type: 'refresh_token', refresh_token: con.credencial.renovar });
      return comToken(t, con.credencial, agora);
    },
    async desconectar() {},

    async enviar(con, pedido, pdf, guardar, endereco) {
      const dias = Math.max(
        1,
        Math.round((Date.parse(`${pedido.prazo}T12:00:00-03:00`) - pedido.agora) / DIA)
      );
      const e = await chamar(con, '/envelopes', {
        metodo: 'POST',
        dados: {
          status: 'sent',
          emailSubject: `Assinatura: ${pedido.titulo}`.slice(0, 100),
          ...(pedido.mensagem && { emailBlurb: pedido.mensagem }),
          documents: [
            {
              documentId: '1',
              name: pedido.titulo.slice(0, 100),
              fileExtension: 'pdf',
              documentBase64: base64(pdf)
            }
          ],
          recipients: {
            signers: pedido.pessoas.map(p => ({
              recipientId: String(p.ordem),
              routingOrder: pedido.em_ordem ? String(p.ordem) : '1',
              name: p.nome,
              email: p.email,
              // Contrato gerado aqui já traz o lugar da assinatura. Nos demais
              // não há campo, e a pessoa escolhe onde assinar.
              ...(pedido.com_ancoras && {
                tabs: {
                  signHereTabs: [
                    {
                      anchorString: ancora(p.ordem),
                      anchorUnits: 'pixels',
                      anchorYOffset: '-4',
                      anchorIgnoreIfNotPresent: 'true'
                    }
                  ]
                }
              })
            }))
          },
          notification: {
            useAccountDefaults: 'false',
            reminders: { reminderEnabled: 'true', reminderDelay: '3', reminderFrequency: '3' },
            expirations: { expireEnabled: 'true', expireAfter: String(dias), expireWarn: '2' }
          },
          eventNotification: {
            url: `${endereco}?id=${pedido.id}`,
            requireAcknowledgment: 'true',
            loggingEnabled: 'true',
            includeDocuments: 'false',
            events: ['envelope-completed', 'envelope-declined', 'envelope-voided', 'recipient-completed'],
            eventData: { version: 'restv2.1', includeData: [] }
          }
        }
      });
      if (!e?.envelopeId) throw new Falha('sem_resposta');
      await guardar({ documento: e.envelopeId });
      return {
        externo: { documento: e.envelopeId },
        pessoas: pedido.pessoas.map(p => ({ id: p.id, externo_id: String(p.ordem) })),
        avisado: true
      };
    },

    async conferir(con, pedido) {
      const e = await chamar(con, `/envelopes/${pedido.externo.documento}?include=recipients`);
      const pessoas = [];
      let recusa = '';
      for (const s of e?.recipients?.signers || []) {
        const p = acharPessoa(pedido, s.recipientId, s.email);
        if (!p) continue;
        if (s.status === 'completed') pessoas.push(marca(p, 'assinou', s.signedDateTime));
        if (s.status === 'declined') {
          pessoas.push(marca(p, 'recusou', s.declinedDateTime));
          recusa = s.declinedReason || recusa;
        }
      }
      if (e?.status === 'completed')
        return { situacao: 'assinada', pessoas, quando: e.completedDateTime || null, pdf: true };
      if (e?.status === 'declined') return { situacao: 'recusada', pessoas, motivo: recusa };
      if (e?.status === 'voided') {
        const vencido = /expir/i.test(e.voidedReason || '');
        return {
          situacao: vencido ? 'expirada' : 'cancelada',
          pessoas,
          motivo: vencido ? '' : e.voidedReason || ''
        };
      }
      return { situacao: 'enviada', pessoas };
    },
    baixar: (con, pedido) =>
      baixarPdf(
        `${con.credencial.base}/restapi/v2.1/accounts/${con.credencial.conta_id}/envelopes/${pedido.externo.documento}/documents/combined?certificate=true`,
        { Authorization: `Bearer ${con.credencial.acesso}`, Accept: 'application/pdf' }
      ),
    cancelar: (con, pedido) =>
      chamar(con, `/envelopes/${pedido.externo.documento}`, {
        metodo: 'PUT',
        dados: { status: 'voided', voidedReason: 'Cancelado pela empresa' }
      }),
    lembrar: (con, pedido) =>
      chamar(con, `/envelopes/${pedido.externo.documento}?resend_envelope=true`, {
        metodo: 'PUT',
        dados: {}
      }),

    // O HMAC da DocuSign só existe se cada cliente ligar na conta dele. O que
    // protege aqui é o código do endereço, e o aviso só pede uma conferência.
    async aviso(texto, _cabecalhos, _segredo, url) {
      const c = JSON.parse(texto);
      return {
        id: url.searchParams.get('id'),
        externo: c.data?.envelopeId || null,
        final: /^envelope-(completed|declined|voided)$/.test(c.event || '')
      };
    }
  };
}
