// ─── Venda › Nova venda ──────────────────────────────────────────────────
// A venda avulsa, sem pré-análise por trás. O botão só existe com a regra
// "Permitir criar venda avulsa" ligada em Configurações Gerais, e o banco
// confere de novo.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { idOuNulo, paraCentavos, soDigitos, toast, traduzErro } from '../base.js';
import { carregar } from '../dados.js';
import { G } from '../estado.js';
import { ehGestor } from '../regras.js';
import { abrirDossie } from './dossie/dossie.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  abrirVendaAvulsa: () => abrirVendaAvulsa(),
  criarVendaAvulsa: () => criarVendaAvulsa()
});

const campo = id => document.getElementById(id);
const opcoes = (lista, vazio) =>
  `<option value="">${esc(vazio)}</option>` +
  lista.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');

function abrirVendaAvulsa() {
  ['va-nome', 'va-cpf', 'va-unidade', 'va-valor'].forEach(id => (campo(id).value = ''));
  campo('va-empr').innerHTML = opcoes(G.empreendimentos, 'Selecione');
  // Corretor cria no próprio nome (o banco grava o dele); só o gestor escolhe.
  campo('va-corretor-bloco').style.display = ehGestor() ? '' : 'none';
  campo('va-corretor').innerHTML = opcoes(G.corretores, 'Sem corretor');
  campo('modal-venda-avulsa').classList.remove('hidden');
  campo('va-nome').focus();
}

async function criarVendaAvulsa() {
  const nome = campo('va-nome').value.trim();
  const cpf = soDigitos(campo('va-cpf').value);
  if (!nome) return toast('Informe o nome do cliente: sem ele a venda não conclui no Repasse.', 'error');
  if (cpf && cpf.length !== 11 && cpf.length !== 14)
    return toast('Confira o CPF ou CNPJ: faltam números.', 'error');
  if (!idOuNulo('va-empr')) return toast('Escolha o empreendimento.', 'error');
  const btn = campo('va-salvar');
  btn.disabled = true;
  try {
    const res = await fetch(A1.rpc('a1_criar_comercial_avulso'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        p_empreendimento: idOuNulo('va-empr'),
        p_unidade: campo('va-unidade').value.trim() || null,
        p_valor_venda: campo('va-valor').value ? paraCentavos(campo('va-valor').value) : null,
        p_corretor: ehGestor() ? idOuNulo('va-corretor') : null,
        p_titular: nome,
        p_titular_cpf: cpf || null
      })
    });
    const corpo = await res.json().catch(() => null);
    if (!res.ok) return toast(traduzErro(corpo), 'error');
    campo('modal-venda-avulsa').classList.add('hidden');
    toast('Venda criada.', 'success');
    await carregar();
    if (typeof corpo === 'string') abrirDossie(corpo);
  } catch {
    toast('Sem conexão com o servidor. A venda não foi criada.', 'error');
  } finally {
    btn.disabled = false;
  }
}
