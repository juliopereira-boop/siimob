// ─── Configurações › Coordenadores ───────────────────────────────────────
// /configuracoes/usuarios/coordenadores
import { A1 } from '../../../../shared/api/config.js';
import { lerParceiros, urlGravarParceiro } from '../../../../shared/api/parceiros.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { SENHA_MINIMA, closeModal, idChip, openModal, sha256, toast } from '../../base.js';
import { G } from '../../estado.js';
import { CAD } from '../repasse/listas-simples.js';
import { CORRETORES, definirCorretores } from './corretores.js';
import { perfisParaSelect } from './perfis.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openCoordenador,
  saveCoordenador
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  deleteCoordenador: el => deleteCoordenador(el.dataset.id),
  openCoordenador: el => openCoordenador(el.dataset.id ?? null),
  saveCoordenador: () => saveCoordenador()
});

// ── Coordenadores ────────────────────────────────────────────────────────────
// O vínculo mora no corretor (extra.coordenador_id). Editar pelo coordenador
// ou pelo corretor altera o mesmo dado — não existem duas verdades.
export async function loadCoordenadores() {
  const [coords, corrs] = await Promise.all([
    lerParceiros('type=eq.coordenador&order=name.asc'),
    lerParceiros('type=eq.corretor&order=name.asc')
  ]);
  CAD.coordenador = Array.isArray(coords) ? coords : [];
  definirCorretores(Array.isArray(corrs) ? corrs : []);
  renderCoordenadores();
}

function corretoresDoCoordenador(coordId) {
  return CORRETORES.filter(c => c.extra && c.extra.coordenador_id === coordId);
}

function renderCoordenadores() {
  const tb = document.getElementById('coordenador-tbody');
  if (!tb) return;
  if (!CAD.coordenador.length) {
    tb.innerHTML =
      '<tr><td colspan="5" style="padding:2rem;text-align:center;color:var(--t3)">Nenhum coordenador cadastrado.</td></tr>';
    return;
  }
  tb.innerHTML = CAD.coordenador
    .map(c => {
      const eq = corretoresDoCoordenador(c.id);
      return `<tr>
      <td style="font-weight:600">${esc(c.name)}</td>
      <td style="color:var(--t2);font-size:.78rem">${esc(c.email || '—')}${c.phone ? `<div style="color:var(--t3)">${esc(c.phone)}</div>` : ''}</td>
      <td>${
        eq.length
          ? `<span style="font-weight:700;color:#a21caf">${eq.length}</span> <span style="color:var(--t3);font-size:.75rem">${esc(
              eq
                .slice(0, 2)
                .map(x => x.name)
                .join(', ')
            )}${eq.length > 2 ? '…' : ''}</span>`
          : '<span style="color:var(--t3);font-size:.75rem">nenhum vinculado</span>'
      }</td>
      <td>${idChip(c.id)}</td>
      <td style="white-space:nowrap">
        <button class="btn btn-ghost btn-sm" data-acao="openCoordenador" data-id="${esc(c.id)}">Editar</button>
        <button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="deleteCoordenador" data-id="${esc(c.id)}">Excluir</button>
      </td></tr>`;
    })
    .join('');
}

let COORD_ID = null;
async function openCoordenador(id) {
  COORD_ID = id || null;
  const c = id ? CAD.coordenador.find(x => x.id === id) : null;
  document.getElementById('coord-title').textContent = c ? 'Editar coordenador' : 'Novo coordenador';
  document.getElementById('coord-nome').value = c?.name || '';
  document.getElementById('coord-email').value = c?.email || '';
  document.getElementById('coord-phone').value = c?.phone || '';
  document.getElementById('coord-cpf').value = c?.cpf || '';
  document.getElementById('coord-senha').value = '';
  // Ausente = marcado, para o coordenador que já existe não perder visão ao ser
  // editado. Quem quiser restringir desmarca de propósito.
  document.getElementById('coord-ve-equipe').checked = !(
    c &&
    c.permissions &&
    c.permissions.ver_todos_analistas === false
  );
  document.getElementById('coord-id-wrap').style.display = c ? '' : 'none';
  document.getElementById('coord-id').value = c?.id || '';

  const box = document.getElementById('coord-corretores');
  box.innerHTML = CORRETORES.length
    ? CORRETORES.map(co => {
        const vinc = co.extra && co.extra.coordenador_id;
        const meu = c && vinc === c.id;
        const outro =
          vinc && (!c || vinc !== c.id) ? (CAD.coordenador.find(x => x.id === vinc) || {}).name : null;
        return `<label style="display:flex;align-items:center;gap:.5rem;font-size:.8rem;cursor:pointer">
          <input type="checkbox" class="coord-corretor" value="${co.id}"${meu ? ' checked' : ''}>
          <span style="flex:1">${esc(co.name)}</span>
          ${outro ? `<span style="font-size:.68rem;color:#9A6008">equipe de ${esc(outro)}</span>` : ''}
        </label>`;
      }).join('')
    : '<div style="color:var(--t3);font-size:.75rem">Nenhum corretor cadastrado ainda.</div>';
  await perfisParaSelect(document.getElementById('cd-perfil'), c?.perfil_id);
  openModal('modal-coordenador-bg');
}

async function saveCoordenador() {
  const nome = document.getElementById('coord-nome').value.trim();
  if (!nome) {
    toast('Informe o nome do coordenador', 'error');
    return;
  }
  const cpf = document.getElementById('coord-cpf').value.replace(/\D/g, '');
  const senha = document.getElementById('coord-senha').value;
  const veEquipe = document.getElementById('coord-ve-equipe').checked;
  if (cpf && cpf.length !== 11) {
    toast('CPF deve ter 11 dígitos', 'error');
    return;
  }
  if (senha && senha.length < SENHA_MINIMA) {
    toast(`A senha precisa de pelo menos ${SENHA_MINIMA} caracteres`, 'error');
    return;
  }

  const payload = {
    tenant_id: G.user.tenant_id,
    type: 'coordenador',
    name: nome,
    email: document.getElementById('coord-email').value.trim(),
    phone: document.getElementById('coord-phone').value.trim(),
    cpf: cpf || null,
    // Coordenador entra para acompanhar a equipe: lê e acompanha, não cria nem
    // apaga processo. Quem precisar de mais recebe do gestor, na tela de
    // usuários — permissão a mais por padrão é como se perde controle.
    permissions: {
      criar_repasses: false,
      editar_repasses: false,
      ver_dashboard: true,
      ver_todos_analistas: veEquipe
    },
    perfil_id: (document.getElementById('cd-perfil') || {}).value || null,
    is_active: true,
    approved: true
  };
  // Só manda a senha quando foi digitada: campo em branco mantém a atual. O
  // gatilho do banco converte para bcrypt na gravação.
  if (senha) payload.password_hash = await sha256(senha + '::a1');
  const btn = document.getElementById('coord-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    let id = COORD_ID;
    const url = urlGravarParceiro(id);
    const res = await fetch(url, {
      method: id ? 'PATCH' : 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.message || 'HTTP ' + res.status);
    }
    if (!id) {
      const [criado] = await res.json().catch(() => []);
      id = criado && criado.id;
    }
    if (!id) throw new Error('O servidor não devolveu o registro criado.');

    // Aplica o vínculo: marcados passam a apontar para este coordenador;
    // desmarcados que apontavam para ele são desvinculados.
    const marcados = new Set([...document.querySelectorAll('.coord-corretor:checked')].map(i => i.value));
    const mudancas = [];
    CORRETORES.forEach(co => {
      const atual = (co.extra && co.extra.coordenador_id) || null;
      const novo = marcados.has(co.id) ? id : atual === id ? null : atual;
      if (novo !== atual) {
        mudancas.push(
          fetch(`${A1.rest('a1_partners')}?id=eq.${co.id}`, {
            method: 'PATCH',
            headers: A1.headers(),
            body: JSON.stringify({ extra: { ...(co.extra || {}), coordenador_id: novo } })
          })
        );
      }
    });
    if (mudancas.length) await Promise.all(mudancas);

    toast(COORD_ID ? 'Coordenador atualizado' : 'Coordenador cadastrado', 'success');
    closeModal('modal-coordenador-bg');
    loadCoordenadores();
  } catch (e) {
    toast('Erro ao salvar: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}

async function deleteCoordenador(id) {
  const c = CAD.coordenador.find(x => x.id === id);
  const eq = corretoresDoCoordenador(id);
  if (
    !confirm(
      `Excluir o coordenador "${c ? c.name : ''}"?` +
        (eq.length ? `\n\n${eq.length} corretor(es) ficarão sem coordenador.` : '')
    )
  )
    return;
  await Promise.all(
    eq.map(co =>
      fetch(`${A1.rest('a1_partners')}?id=eq.${co.id}`, {
        method: 'PATCH',
        headers: A1.headers(),
        body: JSON.stringify({ extra: { ...(co.extra || {}), coordenador_id: null } })
      })
    )
  );
  const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    toast('Coordenador excluído', 'info');
    loadCoordenadores();
  } else toast('Não foi possível excluir', 'error');
}
