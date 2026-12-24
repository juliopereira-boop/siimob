// ─── O aviso do Grupo OLX vira o lead do SIIMOB ──────────────────────────────
//
// Especificação: https://developers.grupozap.com/webhooks/integration_leads.html
// Campo que não conhecemos é ignorado, nunca motivo de recusa: o Grupo OLX
// avisa que acrescenta campos sem avisar.
//
// O documento do anunciante (sellerDocument) não é guardado: é da própria
// empresa e não ajuda o corretor.

export const CANAIS = {
  CLICK_SCHEDULE: 'agendamento',
  CLICK_WHATSAPP: 'clicou no WhatsApp',
  CONTACT_CHAT: 'chat',
  CONTACT_FORM: 'formulário',
  LEAD_FINANCING: 'simulação de financiamento',
  PHONE_VIEW: 'viu o telefone',
  VISIT_REQUEST: 'pediu visita',
  MCMV: 'simulação Minha Casa Minha Vida'
};
const TIPO_IMOVEL = { APARTMENT: 'Apartamento', HOME: 'Casa', HOUSE: 'Casa' };

/**
 * Texto limpo e curto. Sem caracteres de controle e sem emoji cortado ao meio:
 * o Postgres recusa os dois, e o portal ficaria reenviando para sempre.
 */
export function texto(v, max = 200) {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const limpo = Array.from(String(v))
    .filter(c => {
      const n = c.codePointAt(0);
      return !(n < 32 && n !== 10) && n !== 127 && !(n >= 0xd800 && n <= 0xdfff);
    })
    .slice(0, max)
    .join('')
    .trim();
  return limpo || null;
}
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** ddd + phone (o phoneNumber está em desuso) no formato +55DDDNÚMERO. */
export function telefone(l) {
  const so = v => (texto(v, 30) || '').replace(/\D/g, '');
  const numero = so(l.phone);
  const ddd = so(l.ddd).replace(/^0/, '');
  let d = numero ? (numero.length <= 9 ? ddd + numero : numero) : so(l.phoneNumber);
  if (!d) return null;
  if (/^0\d{10,11}$/.test(d)) d = d.slice(1);
  if (d.length === 10 || d.length === 11) return `+55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return `+${d}`;
  return d;
}

const reais = v => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n)
    ? `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : null;
};

/** A simulação, com os mesmos nomes nos três formatos em que ela pode vir. */
function simulacao(extra) {
  const m = obj(extra.mcmv);
  const f = obj(extra.financing);
  const s = obj(extra.lead_financing);
  const local = obj(m.propertyLocation || f.propertyLocation || s.property_location);
  const unidade = texto(m.unitType || f.unitType || s.unit_type, 60);
  const faixa = texto(m.subsidyRange, 40);
  return [
    ['Valor do imóvel', reais(m.propertyValue ?? f.propertyValue ?? s.property_value)],
    ['Entrada', reais(m.downPayment)],
    ['Entrada com FGTS', reais(f.valueFgtsContribution ?? s.value_fgts_contribution)],
    ['Financiamento estimado', reais(m.estimatedFinancingAmount)],
    ['Tempo de financiamento', texto(f.financingTime || s.financing_time, 80)],
    ['Prazo para comprar', texto(m.urgencyToBuy || f.urgencyToBuy || s.urgency_to_buy, 80)],
    ['Faixa de subsídio', faixa && faixa.replace(/^FAIXA_/, 'Faixa ')],
    [
      'Tem o mínimo de FGTS',
      typeof m.hasMinimumFgtsContribution === 'boolean'
        ? m.hasMinimumFgtsContribution
          ? 'Sim'
          : 'Não'
        : null
    ],
    ['Tipo de imóvel', unidade && (TIPO_IMOVEL[unidade] || unidade)],
    ['Onde procura', [texto(local.city, 80), texto(local.state, 40)].filter(Boolean).join(' / ') || null]
  ];
}

/** null = não é um lead do Grupo OLX (falta o originLeadId). */
export function arrumar(corpo) {
  const l = obj(corpo);
  // O id decide o que é repetido: cortar um id longo faria dois virarem um.
  const externo = texto(l.originLeadId, 121);
  if (!externo || externo.length > 120) return null;
  const extra = obj(l.extraData);
  const mcmv = l.leadOrigin === 'MCMV_OLX';
  const tipo = mcmv ? 'MCMV' : texto(extra.leadType, 40);
  const canal = (tipo && Object.hasOwn(CANAIS, tipo) && CANAIS[tipo]) || null;
  const anuncio = texto(l.clientListingId, 120);
  const negocio = l.transactionType === 'RENT' ? 'aluguel' : l.transactionType === 'SELL' ? 'venda' : null;

  // O pedido de avaliação vem colado no fim da mensagem do cliente.
  const mensagem = (texto(l.message, 2500) || '')
    .replace(/\s*Sua opinião é muito importante para nós\.[\s\S]*$/, '')
    .trim();
  const izi = texto(extra.izi, 600);
  const avaliar = (texto(extra.feedback, 600) || '').match(/https:\/\/\S+/);

  const respostas = [
    ['Código do anúncio', anuncio],
    ['Código no portal', texto(l.originListingId, 120)],
    ['Contato por', canal],
    ['Negócio', negocio === 'aluguel' ? 'Aluguel' : negocio === 'venda' ? 'Venda' : null],
    ['Temperatura', texto(l.temperature, 30)],
    ['Interesse', extra.leadCerto === true ? 'Veio de um anúncio semelhante' : null],
    ...simulacao(extra)
  ]
    .filter(([, r]) => r)
    .map(([pergunta, resposta]) => ({ pergunta, resposta }));

  return {
    externo,
    nome: texto(l.name, 160),
    telefone: telefone(l),
    email: texto(l.email, 160),
    anuncio,
    tipo,
    canal,
    negocio,
    sem_anuncio: !anuncio && !mcmv && tipo !== 'LEAD_FINANCING',
    observacoes:
      [
        mensagem && `Mensagem: ${mensagem}`,
        respostas.map(r => `${r.pergunta}: ${r.resposta}`).join('\n'),
        izi,
        avaliar && `Avaliar este lead no portal: ${avaliar[0]}`
      ]
        .filter(Boolean)
        .join('\n\n')
        .trim() || null,
    respostas
  };
}
