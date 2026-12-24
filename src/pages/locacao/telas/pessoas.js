// @ts-check
// ─── Locação › Pessoas ───────────────────────────────────────────────────
// /locacao/pessoas
import {
  G,
  PAPEIS,
  abrirModal,
  aviso,
  campo,
  fmtDoc,
  gravar,
  opcoes,
  pessoa,
  selo,
  tabela
} from '../../../modules/locacao/base.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lcNovaPessoa: () => formPessoa(null),
  lcEditarPessoa: el => formPessoa(el.dataset.id || null)
});

export function pessoas() {
  const q = G.filtro.busca;
  const l = G.pessoas.filter(p => !q || String(p.nome).toLowerCase().includes(q));
  return tabela(
    ['Nome', 'Papéis', 'CPF/CNPJ', 'Contato', 'Repasse', ''],
    l.map(
      p => `<tr data-id="${esc(p.id)}">
        <td>${esc(p.nome)}${p.ativo === false ? ` ${selo('off', 'Inativa')}` : ''}</td>
        <td>${(p.papeis || []).map((/** @type {string} */ k) => selo('info', PAPEIS[k] || k)).join(' ')}</td>
        <td class="lc-mono">${esc(fmtDoc(p.documento))}</td>
        <td>${esc(p.telefone || '')}<small>${esc(p.email || '')}</small></td>
        <td>${p.pix ? `PIX ${esc(p.pix)}` : '—'}</td>
        <td class="lc-acoes"><button class="lc-btn lc-btn-p" data-acao="lcEditarPessoa" data-id="${esc(p.id)}">Editar</button></td></tr>`
    ),
    'Nenhuma pessoa cadastrada.'
  );
}

// ─── Formulários ─────────────────────────────────────────────────────────────
function formPessoa(/** @type {string|null} */ id) {
  const p = pessoa(id) || { tipo_pessoa: 'pf', papeis: [] };
  abrirModal(
    id ? 'Editar pessoa' : 'Nova pessoa',
    `<div class="lc-form">
      <label>Tipo<select id="lp-tipo">${opcoes({ pf: 'Pessoa física', pj: 'Pessoa jurídica' }, p.tipo_pessoa)}</select></label>
      <label class="lc-largo">Nome *<input id="lp-nome" maxlength="160" value="${esc(p.nome || '')}"></label>
      <label>CPF/CNPJ<input id="lp-doc" maxlength="18" value="${esc(fmtDoc(p.documento))}" autocomplete="off"></label>
      <label>Telefone<input id="lp-fone" type="tel" maxlength="40" value="${esc(p.telefone || '')}"></label>
      <label>E-mail<input id="lp-email" type="email" maxlength="160" value="${esc(p.email || '')}"></label>
      <label class="lc-largo">Endereço<input id="lp-endereco" maxlength="300" value="${esc(p.endereco || '')}"></label>
      <label>Chave PIX (repasse)<input id="lp-pix" maxlength="140" value="${esc(p.pix || '')}"></label>
      <label>Banco / agência / conta<input id="lp-banco" maxlength="200" value="${esc(p.banco || '')}"></label>
      <fieldset class="lc-largo"><legend>Papéis</legend>${Object.entries(PAPEIS)
        .map(
          ([k, v]) =>
            `<label class="lc-check"><input type="checkbox" class="lp-papel" value="${esc(k)}"${(p.papeis || []).includes(k) ? ' checked' : ''}> ${esc(v)}</label>`
        )
        .join('')}</fieldset>
      ${id ? `<label class="lc-check"><input type="checkbox" id="lp-ativo"${p.ativo !== false ? ' checked' : ''}> Ativa</label>` : ''}
    </div>`,
    async () => {
      const nome = campo('lp-nome');
      const doc = campo('lp-doc').replace(/\D/g, '');
      if (nome.length < 2) throw new Error('Informe o nome.');
      if (doc && doc.length !== 11 && doc.length !== 14) throw new Error('CPF tem 11 dígitos e CNPJ, 14.');
      const papeis = [...document.querySelectorAll('.lp-papel:checked')].map(
        i => /** @type {HTMLInputElement} */ (i).value
      );
      const ativo = document.getElementById('lp-ativo');
      await gravar(
        'a1_lc_pessoas',
        {
          ...(id ? {} : { tenant_id: (A1.user || {}).tenant_id }),
          tipo_pessoa: campo('lp-tipo') === 'pj' ? 'pj' : 'pf',
          nome,
          documento: doc || null,
          telefone: campo('lp-fone') || null,
          email: campo('lp-email') || null,
          endereco: campo('lp-endereco') || null,
          pix: campo('lp-pix') || null,
          banco: campo('lp-banco') || null,
          papeis,
          ativo: ativo ? /** @type {HTMLInputElement} */ (ativo).checked : true,
          atualizado_em: new Date().toISOString()
        },
        id
      );
      aviso('Pessoa salva.');
    }
  );
}
