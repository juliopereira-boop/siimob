// @ts-check
// ─── Planos do site: dados e contas (sem tela) ──────────────────────────────
//
// A tabela de preços vem do banco (a1_site_tipos, a1_site_planos,
// a1_site_modulos: leitura pública). As contas daqui são só a PRÉVIA que o
// lead vê; quem cobra é a1_vendas_preco() no banco, com a mesma regra:
//   Personalizado = preço por usuário × usuários (mínimo 3) + módulos, com as
//   dependências entrando sozinhas (Venda puxa Pré-análise, Central puxa Leads).
//   Tipo com usuarios_fixo (corretor = 1): sempre esse número de usuários.
// Ver database/migrations/2026-12-16_planos_site.sql e 2026-12-17_planos_corretor_individual.sql.
import { A1_KEY, A1_URL } from '../../shared/api/config.js';

export const MINIMO_USUARIOS = 3;
export const MAXIMO_USUARIOS = 500;
export const CHECKOUT = `${A1_URL}/functions/v1/planos-checkout`;

const cab = { apikey: A1_KEY, Authorization: `Bearer ${A1_KEY}` };

/** Lê a tabela de preços inteira. */
export async function lerTabela() {
  const ler = async (/** @type {string} */ c) => {
    const r = await fetch(`${A1_URL}/rest/v1/${c}`, { headers: cab });
    if (!r.ok) throw new Error('tabela_indisponivel');
    return r.json();
  };
  const [tipos, planos, modulos] = await Promise.all([
    ler('a1_site_tipos?ativo=is.true&order=ordem.asc'),
    ler('a1_site_planos?order=ordem.asc'),
    ler('a1_site_modulos?order=ordem.asc')
  ]);
  return { tipos, planos, modulos };
}

/** Chama a função planos-checkout. O nome da ação vai em `acao` no corpo
 * do pedido (não é uma data-acao de tela). */
export async function checkout(/** @type {string} */ nome, /** @type {any} */ dados) {
  const corpo = { ...(dados || {}), acao: nome };
  let r;
  try {
    r = await fetch(CHECKOUT, {
      method: 'POST',
      headers: { ...cab, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo)
    });
  } catch {
    return { status: 0, corpo: { erro: 'sem_conexao' } };
  }
  return { status: r.status, corpo: await r.json().catch(() => ({ erro: 'falha' })) };
}

/** O pedido pelo token (a página de cadastro). */
export async function lerPedido(/** @type {string} */ token) {
  const r = await fetch(`${A1_URL}/rest/v1/rpc/a1_vendas_status`, {
    method: 'POST',
    headers: { ...cab, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token })
  });
  if (!r.ok) throw new Error('indisponivel');
  return r.json();
}

/** Os módulos escolhidos mais as dependências (na ordem da tabela). */
export function comDependencias(/** @type {any[]} */ modulosDoTipo, /** @type {string[]} */ escolhidos) {
  const set = new Set(escolhidos);
  for (let volta = 0; volta < 3; volta++) {
    for (const m of modulosDoTipo) if (set.has(m.modulo_key)) (m.depende || []).forEach(d => set.add(d));
  }
  return modulosDoTipo.filter(m => set.has(m.modulo_key)).map(m => m.modulo_key);
}

/** "1 usuário" ou "até N usuários" (Personalizado: "N usuários"). */
export function txtUsuarios(/** @type {number} */ n, ate = true) {
  return Number(n) === 1 ? '1 usuário' : `${ate ? 'até ' : ''}${n} usuários`;
}

/** Prévia do Personalizado. */
export function precoPersonalizado(
  /** @type {any} */ tipo,
  /** @type {any[]} */ modulosDoTipo,
  /** @type {number} */ usuarios,
  /** @type {string[]} */ escolhidos
) {
  const u = tipo.usuarios_fixo
    ? Number(tipo.usuarios_fixo)
    : Math.max(MINIMO_USUARIOS, Math.min(MAXIMO_USUARIOS, Math.round(Number(usuarios) || 0)));
  const mods = comDependencias(modulosDoTipo, escolhidos);
  const somaMods = modulosDoTipo
    .filter(m => mods.includes(m.modulo_key))
    .reduce((s, m) => s + Number(m.preco), 0);
  return {
    usuarios: u,
    modulos: mods,
    porUsuarios: Math.round(Number(tipo.preco_usuario) * u * 100) / 100,
    porModulos: Math.round(somaMods * 100) / 100,
    valor: Math.round((Number(tipo.preco_usuario) * u + somaMods) * 100) / 100
  };
}

/** O plano fechado mais barato que cobre a escolha (para sugerir), ou null. */
export function planoQueCobre(
  /** @type {any[]} */ planosDoTipo,
  /** @type {number} */ usuarios,
  /** @type {string[]} */ mods,
  /** @type {number} */ valor
) {
  const cobre = planosDoTipo
    .filter(
      p => p.usuarios >= usuarios && mods.every(m => (p.modulos || []).includes(m)) && Number(p.preco) < valor
    )
    .sort((a, b) => Number(a.preco) - Number(b.preco));
  return cobre[0] || null;
}

/** CPF ou CNPJ pelo dígito verificador (a mesma regra de a1_doc_valido). */
export function docValido(/** @type {string} */ doc) {
  const d = String(doc || '').replace(/\D/g, '');
  if (d.length === 11) {
    if (/^(\d)\1{10}$/.test(d)) return false;
    const dig = (/** @type {number} */ n) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
      const r = (s * 10) % 11;
      return r === 10 ? 0 : r;
    };
    return dig(9) === Number(d[9]) && dig(10) === Number(d[10]);
  }
  if (d.length === 14) {
    if (/^(\d)\1{13}$/.test(d)) return false;
    const dig = (/** @type {number[]} */ pesos) => {
      const s = pesos.reduce((t, p, i) => t + Number(d[i]) * p, 0);
      const r = s % 11;
      return r < 2 ? 0 : 11 - r;
    };
    return (
      dig([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) &&
      dig([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13])
    );
  }
  return false;
}

export function mascaraDoc(/** @type {string} */ v) {
  const d = String(v || '')
    .replace(/\D/g, '')
    .slice(0, 14);
  if (d.length <= 11)
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function mascaraFone(/** @type {string} */ v) {
  const d = String(v || '')
    .replace(/\D/g, '')
    .slice(0, 11);
  if (d.length > 10) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length > 6) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return d;
}

export const brl = (/** @type {any} */ v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** Mensagens de erro da função e do banco, em português. */
export const ERROS = {
  nome_invalido: 'Informe o nome completo ou a razão social.',
  email_invalido: 'Confira o e-mail.',
  cpf_cnpj_invalido: 'CPF ou CNPJ inválido. Confira os números.',
  telefone_invalido: 'Confira o WhatsApp (DDD + número).',
  minimo_3_usuarios: 'O mínimo é de 3 usuários.',
  maximo_500_usuarios: 'Para mais de 500 usuários, fale com a gente.',
  escolha_um_modulo: 'Escolha pelo menos um módulo.',
  modulo_invalido: 'Um dos módulos não está disponível para este tipo.',
  plano_invalido: 'Plano indisponível. Atualize a página.',
  tipo_invalido: 'Tipo indisponível. Atualize a página.',
  muitas_tentativas: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.',
  sem_conexao: 'Sem conexão. Confira a internet e tente de novo.',
  asaas: 'O pagamento não pôde ser criado agora. Tente de novo em instantes.',
  pedido_invalido: 'Não encontramos esta assinatura.',
  pedido_nao_pago: 'O pagamento ainda não foi confirmado.',
  pedido_ja_cadastrado: 'Esta assinatura já foi cadastrada. Entre com o CPF e a senha.',
  empresa_invalida: 'Informe o nome da empresa.',
  responsavel_invalido: 'Informe o nome do responsável.',
  cpf_invalido: 'CPF do responsável inválido.',
  cnpj_obrigatorio: 'Informe o CNPJ da empresa.',
  cnpj_invalido: 'CNPJ inválido.',
  senha_curta: 'A senha precisa ter pelo menos 8 caracteres.',
  falha: 'Algo deu errado. Tente de novo em instantes.'
};
export const erroTxt = (/** @type {any} */ c) => /** @type {any} */ (ERROS)[c] || ERROS.falha;
