// ─── Configurações › Configurações Gerais ────────────────────────────────
// /configuracoes/geral
import { a1GeralCarregar, a1GeralNormalizar } from '../../../modules/configuracoes/regras-gerais.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { showToast } from '../base.js';
import { G } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  geralSalvar: () => geralSalvar()
});

// ── Configurações Gerais ────────────────────────────────────────────────────
// As regras-mãe do cliente. O catálogo, os padrões e a leitura moram em
// src/modules/configuracoes/regras-gerais.js, porque os módulos precisam da MESMA verdade: se esta tela
// guardasse a sua interpretação, a Venda e o Repasse leriam outra coisa e a
// regra valeria diferente em cada aba.
const GERAL_CAMPOS = [
  {
    chave: 'criar_pre_analise_avulsa',
    rotulo: 'Permitir criar pré-análise avulsa',
    ajuda:
      'Deixa abrir uma pré-análise direto, sem partir de um Lead. Desligada, a pré-análise só nasce de um Lead — e o botão de criar some do módulo para todo mundo.'
  },
  {
    chave: 'criar_venda_avulsa',
    rotulo: 'Permitir criar venda avulsa',
    ajuda:
      'Deixa abrir uma venda direto, sem partir de uma pré-análise aprovada. Ligada, o botão de criar venda aparece no módulo Venda para quem tem a permissão.'
  },
  {
    chave: 'criar_repasse_avulso',
    rotulo: 'Permitir criar repasse avulso',
    ajuda:
      'Deixa abrir um repasse direto, sem uma venda por trás. Desligada, o repasse só nasce do selo VENDIDO da esteira da Venda, e o botão some do módulo Repasse.'
  },
  {
    chave: 'permitir_cpf_duplicado',
    rotulo: 'Habilitar cadastro de CPF duplicado',
    ajuda:
      'Ligada, permite cadastrar mais de uma pessoa com o mesmo CPF na Pré-análise. Desligada, o banco impede a duplicidade. Não altera o CPF usado para login de usuários.'
  }
];

export async function geralCarregarTela() {
  G.geral = await a1GeralCarregar();
  const alvo = document.getElementById('geral-lista');
  if (!alvo) return;
  alvo.innerHTML = GERAL_CAMPOS.map(
    c => `
    <label style="display:flex;gap:.7rem;align-items:flex-start;padding:.85rem 0;border-bottom:1px solid var(--border);cursor:pointer">
      <input type="checkbox" id="geral-${esc(c.chave)}" ${G.geral[c.chave] ? 'checked' : ''} style="margin-top:.2rem;width:1rem;height:1rem;flex:none">
      <span>
        <span style="display:block;font-size:.85rem;font-weight:700">${esc(c.rotulo)}</span>
        <span style="display:block;font-size:.76rem;color:var(--t3);line-height:1.5;margin-top:.2rem">${esc(c.ajuda)}</span>
      </span>
    </label>`
  ).join('');
  const av = document.getElementById('geral-aviso');
  if (av) av.textContent = '';
}

async function geralSalvar() {
  const valor = {};
  GERAL_CAMPOS.forEach(c => {
    const el = document.getElementById('geral-' + c.chave);
    valor[c.chave] = !!(el && el.checked);
  });
  const res = await fetch(A1.rest('a1_config'), {
    method: 'POST',
    headers: A1.upsertHeaders(),
    body: JSON.stringify({ tenant_id: G.user.tenant_id, key: 'geral', value: JSON.stringify(valor) })
  });
  if (res.ok) {
    G.geral = a1GeralNormalizar(valor);
    showToast('Configurações gerais salvas');
    // O aviso existe porque a mudança não alcança quem já está com o módulo
    // aberto noutra aba: o botão de criar é decidido no boot daquela tela.
    const av = document.getElementById('geral-aviso');
    if (av) av.textContent = 'Quem já está com um módulo aberto precisa recarregar para ver a mudança.';
  } else showToast('Erro ao salvar', 'error');
}
