// Assinatura eletrônica nas telas (t-assinatura-*.js): o banco e a função de
// mentira que os três arquivos usam. São três porque a licença dos módulos no
// andaime é uma por processo, e assim rodam em paralelo.
//
// O que precisa valer:
//   - sem licença, para parceiro ou sem conta conectada, nada aparece;
//   - a chave vai para a função e nunca volta para a tela;
//   - o contrato da venda vai com os compradores e o e-mail do cadastro;
//   - em assinatura, "Marcar assinado" some; ao concluir, abre o PDF assinado;
//   - a Locação manda um PDF de verdade, com o lugar de assinar de cada um;
//   - recusa e erro viram frase; nome vindo do banco nunca vira HTML.
const { abrir: abrirPagina, checa, resumo } = require('./comum');

const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';
const texto = (p, sel) => p.evaluate(s => (document.querySelector(s) || {}).textContent || '', sel);

/** Banco e função de mentira, com a mesma regra de "um pedido aberto por documento". */
function mundo(ini = {}) {
  const e = {
    contas: [],
    opcoes: [],
    pedidos: [],
    fn: [],
    uploads: [],
    docusign: false,
    contratos: null,
    ...ini
  };
  const novo = d => {
    const a = {
      id: `as${e.pedidos.length + 1}`,
      contrato_id: d.contrato_id,
      documento: d.documento || null,
      provedor: d.provedor,
      titulo: d.titulo,
      situacao: 'enviada',
      motivo: null,
      prazo: '2027-01-25',
      criado_em: '2026-12-26T12:00:00Z',
      arquivo_assinado: null,
      pode_mexer: true,
      pessoas: d.pessoas.map((x, i) => ({
        ...x,
        ordem: i + 1,
        situacao: 'pendente',
        link: d.provedor === 'zapsign' ? `https://app.zapsign.co/verificar/s${i}` : null
      }))
    };
    e.pedidos.unshift(a);
    return a;
  };
  const acoes = {
    estado: () => ({ contas: e.contas, docusign: e.docusign }),
    conectar: d => {
      if (/errada/.test(d.token))
        return { __status: 422, corpo: { erro: 'credencial_recusada', detalhe: '' } };
      e.contas = [
        ...e.contas.filter(c => c.provedor !== d.provedor),
        {
          provedor: d.provedor,
          ambiente: d.ambiente,
          conta: `chave final ${d.token.slice(-4)}`,
          padrao: !e.contas.length,
          problema: null,
          abertas: 2
        }
      ];
      return { ok: true };
    },
    desconectar: d => {
      e.contas = e.contas.filter(c => c.provedor !== d.provedor);
      return { ok: true };
    },
    docusign_iniciar: () => ({ url: e.urlDocusign || 'https://account.docusign.com/oauth/auth?x=1' }),
    docusign_concluir: d =>
      d.code === 'bom' ? { ok: true } : { __status: 422, corpo: { erro: 'autorizacao_invalida' } },
    enviar: d => {
      if (e.falha) return { __status: 422, corpo: e.falha };
      novo(d);
      if (e.contratos)
        Object.assign(e.contratos[0], { status: 'AGUARDANDO_ASSINATURA', provedor: 'ZapSign' });
      return { ok: true, id: 'as1', avisado: true };
    },
    conferir: () => {
      if (e.proxima) e.proxima();
      return { ok: true, situacao: 'x' };
    },
    lembrar: () => ({ ok: true }),
    cancelar: () => {
      Object.assign(e.pedidos[0], { situacao: 'cancelada', concluido_em: '2026-12-26T13:00:00Z' });
      return { ok: true, situacao: 'cancelada' };
    }
  };
  e.antes = (url, metodo, corpo) => {
    if (url.includes('/functions/v1/assinaturas')) {
      const d = JSON.parse(corpo);
      e.fn.push(d);
      return acoes[d.acao](d);
    }
    const r = /rpc\/(a1_assinatura\w+)/.exec(url);
    if (r) {
      const d = JSON.parse(corpo || '{}');
      e.fn.push({ acao: r[1], ...d });
      if (r[1] === 'a1_assinatura_opcoes') return e.opcoes;
      if (r[1] === 'a1_assinaturas_lista')
        return e.pedidos.filter(a => d.p_contratos.includes(a.contrato_id));
      if (r[1] === 'a1_assinatura_contas') return e.contas;
      if (r[1] === 'a1_assinatura_definir_padrao') {
        e.contas = e.contas.map(c => ({ ...c, padrao: c.provedor === d.p_provedor }));
        return { ok: true };
      }
    }
    if (url.includes('/storage/v1/object/case-documents/') && metodo === 'POST') {
      e.uploads.push({ caminho: decodeURIComponent(url.split('case-documents/')[1]), corpo });
      return { Key: 'x' };
    }
    if (url.includes('/storage/v1/object/sign/')) {
      e.assinou = url.split('/sign/')[1];
      return { signedURL: '/object/sign/x?token=1' };
    }
    if (e.contratos && url.includes('/rest/v1/a1_co_contratos') && metodo === 'GET') return e.contratos;
    return e.mais ? e.mais(url, metodo, corpo) : undefined;
  };
  e.fez = a => e.fn.filter(x => x.acao === a);
  return e;
}

const erros = [];
const fim = async a => {
  checa('sem script injetado', (await a.p.evaluate(() => window.__XSS)) === 0);
  erros.push(...a.erros);
  await a.b.close();
};

const OPC = [
  { provedor: 'zapsign', ambiente: 'producao', padrao: true },
  { provedor: 'clicksign', ambiente: 'teste', padrao: false }
];

// Aqui nada demora: esperar 30 segundos por um botão que não vem só atrasa.
async function abrir(pag, opc) {
  const a = await abrirPagina(pag, opc);
  a.p.setDefaultTimeout(8000);
  return a;
}
// O 422 é de propósito (recusa do provedor) e o navegador o escreve no console.
const terminar = () => resumo(erros.filter(x => !/status of 422/.test(x)));
module.exports = { abrir, checa, erros, fim, mundo, OPC, terminar, texto, XSS };
