// ─── Configurações › Perfis de acesso ────────────────────────────────────
// /configuracoes/usuarios/perfis
// E as caixas de permissão que os cadastros de gente mostram.
import { A1 } from '../../../../shared/api/config.js';
import {
  A1_PERFIS_MODELO,
  A1_PERMISSOES,
  A1_ROTULO_MODULO,
  a1PermissoesPorModulo
} from '../../../../shared/auth/permissoes.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { closeModal, toast } from '../../base.js';
import { G } from '../../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  perfilAbrir,
  perfilAplicado
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  perfilAbrir: el => perfilAbrir(el.dataset.id ?? null),
  perfilApagar: el => perfilApagar(el.dataset.id),
  perfilAplicado: el => perfilAplicado(el.dataset.idsel, el.dataset.classe),
  perfilSalvar: () => perfilSalvar(),
  perfisSemear: () => perfisSemear()
});

// O editor de esteira em tabela viveu aqui. Saiu porque virou DOIS editores
// para a mesma coisa: uma tabela em Configurações e o quadro do Repasse em
// workflow.html. O gestor tinha de aprender os dois, e um deles nem mostrava
// as setas. O quadro passou a atender os módulos novos, e este ficou órfão.
// Manter código que ninguém chama é guardar armadilha para quem vier depois.

// ══ Perfis de acesso ═════════════════════════════════════════════════════════
// O que o gestor descreve aqui vira a permissão efetiva de todo mundo vinculado.
// A resolução de verdade mora em duas pontas que precisam concordar:
// a1_perm() no banco, que decide o que a API entrega, e a1RefreshPartnerPerms()
// em src/shared/auth/auth.js, que decide o que a tela mostra. Esta tela só edita a descrição.
export const PERFIS = { lista: [], editando: null };

export async function perfisCarregar() {
  const corpo = document.getElementById('perfis-corpo');
  corpo.innerHTML = '<div class="pt-empty">carregando…</div>';
  const linhas = await fetch(`${A1.rest('a1_perfis')}?order=nome.asc`, { headers: A1.headers() })
    .then(r => (r.ok ? r.json() : []))
    .catch(() => []);
  PERFIS.lista = Array.isArray(linhas) ? linhas : [];
  perfisRender();
}

// Quais permissões existem para ESTE cliente. Um módulo não liberado não
// aparece — do mesmo jeito que a aba dele não aparece.
function perfisDisponiveis() {
  return a1PermissoesPorModulo({
    crm: !!G.temCRM,
    PRE_ANALISE: !!G.temPA,
    COMERCIAL: !!G.temCO,
    repasse: G.temRepasse === true,
    registro: !!G.temRegistro,
    DISPOSICAO: !!G.temDisp,
    financeiro: !!G.temFin
  });
}

export function perfisRender() {
  const corpo = document.getElementById('perfis-corpo');
  const btnModelos = document.getElementById('perfis-modelos');
  if (btnModelos) btnModelos.style.display = PERFIS.lista.length ? 'none' : '';

  if (!PERFIS.lista.length) {
    corpo.innerHTML = `<div class="pt-empty">
      Nenhum perfil ainda. Enquanto não houver, cada pessoa continua valendo pelas
      marcas soltas do cadastro dela — que é como o sistema sempre funcionou.</div>`;
    return;
  }

  const nomes = Object.fromEntries(A1_PERMISSOES.map(p => [p.chave, p.rotulo]));
  corpo.innerHTML = `<div class="tbl-wrap"><table class="pt-table"><thead><tr>
      <th>Perfil</th><th>O que pode fazer</th><th>Pessoas</th><th></th>
    </tr></thead><tbody>${PERFIS.lista
      .map(p => {
        const marcadas = Object.entries(p.permissions || {})
          .filter(([, v]) => v === true)
          .map(([k]) => nomes[k] || k);
        return `<tr>
        <td><div style="font-weight:700">${esc(p.nome)}</div>
          ${p.descricao ? `<div style="font-size:.7rem;color:var(--t3)">${esc(p.descricao)}</div>` : ''}
          ${p.ativo === false ? '<span class="pt-badge pt-off">Inativo</span>' : ''}</td>
        <td style="font-size:.73rem;color:var(--t2);max-width:420px">
          ${marcadas.length ? esc(marcadas.join(' · ')) : '<em>nada — quem estiver neste perfil não faz nada</em>'}</td>
        <td class="mono" id="perfil-qtd-${esc(p.id)}">—</td>
        <td style="text-align:right;white-space:nowrap">
          <button class="btn btn-ghost btn-xs" data-acao="perfilAbrir" data-id="${esc(p.id)}">Editar</button>
          <button class="btn btn-danger btn-xs" data-acao="perfilApagar" data-id="${esc(p.id)}">Excluir</button>
        </td></tr>`;
      })
      .join('')}</tbody></table></div>`;
  perfisContarPessoas();
}

// Quantas pessoas estão em cada perfil. Importa na hora de mexer: alterar um
// perfil com trinta pessoas é diferente de alterar um vazio, e a tela tem de
// dizer isso antes, não depois.
async function perfisContarPessoas() {
  const linhas = await fetch(`${A1.rest('a1_partners')}?select=perfil_id&perfil_id=not.is.null`, {
    headers: A1.headers()
  })
    .then(r => (r.ok ? r.json() : []))
    .catch(() => []);
  const conta = {};
  (Array.isArray(linhas) ? linhas : []).forEach(l => {
    conta[l.perfil_id] = (conta[l.perfil_id] || 0) + 1;
  });
  PERFIS.lista.forEach(p => {
    const el = document.getElementById('perfil-qtd-' + p.id);
    if (el) el.textContent = conta[p.id] || 0;
  });
}

function perfilAbrir(id) {
  PERFIS.editando = id ? PERFIS.lista.find(x => x.id === id) || null : null;
  const p = PERFIS.editando || { nome: '', descricao: '', permissions: {}, ativo: true };
  const grupos = perfisDisponiveis();

  // Perfil NOVO nasce fechado — é de propósito, e está escrito no catálogo. A
  // única exceção é 'ver_repasses': ela não concede nada, ela abre o módulo.
  // Um perfil novo que nascesse com ela desmarcada trancaria para fora do
  // Repasse todo mundo que fosse vinculado a ele, e o gestor não teria como
  // adivinhar que a caixa desmarcada era a causa.
  const novo = !PERFIS.editando;
  const marcada = chave => (novo ? chave === 'ver_repasses' : (p.permissions || {})[chave] === true);

  const blocos = [...grupos.entries()]
    .map(
      ([mod, itens]) => `
    <div class="pf-grupo">
      <div class="pf-grupo-titulo">${esc(A1_ROTULO_MODULO[mod] || mod)}</div>
      ${itens
        .map(
          i => `
        <label class="pf-item" title="${esc(i.ajuda)}">
          <input type="checkbox" class="pf-perm" data-chave="${esc(i.chave)}"
                 ${marcada(i.chave) ? 'checked' : ''}>
          <span><span class="pf-rotulo">${esc(i.rotulo)}</span>
            <span class="pf-ajuda">${esc(i.ajuda)}</span></span>
        </label>`
        )
        .join('')}
    </div>`
    )
    .join('');

  document.getElementById('modal-perfil-titulo').textContent = id ? 'Editar perfil' : 'Novo perfil';
  document.getElementById('perfil-nome').value = p.nome || '';
  document.getElementById('perfil-desc').value = p.descricao || '';
  document.getElementById('perfil-ativo').checked = p.ativo !== false;
  document.getElementById('perfil-permissoes').innerHTML = blocos;
  document.getElementById('perfil-erro').style.display = 'none';
  document.getElementById('modal-perfil-bg').classList.remove('hidden');
}

async function perfilSalvar() {
  const nome = document.getElementById('perfil-nome').value.trim();
  const erro = document.getElementById('perfil-erro');
  if (!nome) {
    erro.textContent = 'Dê um nome ao perfil.';
    erro.style.display = 'block';
    return;
  }

  const permissions = {};
  document.querySelectorAll('#perfil-permissoes .pf-perm').forEach(c => {
    if (c.checked) permissions[c.dataset.chave] = true;
  });

  const corpo = {
    tenant_id: G.user.tenant_id,
    nome,
    descricao: document.getElementById('perfil-desc').value.trim() || null,
    permissions,
    ativo: document.getElementById('perfil-ativo').checked,
    atualizado_em: new Date().toISOString()
  };

  const alvo = PERFIS.editando ? `${A1.rest('a1_perfis')}?id=eq.${PERFIS.editando.id}` : A1.rest('a1_perfis');
  const res = await fetch(alvo, {
    method: PERFIS.editando ? 'PATCH' : 'POST',
    headers: A1.headers(),
    body: JSON.stringify(corpo)
  });
  if (!res.ok) {
    // Nome repetido tem índice único: dois perfis "Corretor" seriam dois
    // significados para a mesma palavra na tela de cadastro.
    const m = await res.json().catch(() => ({}));
    erro.textContent = /duplicate|unique/i.test(m.message || '')
      ? 'Já existe um perfil com esse nome.'
      : 'Não foi possível salvar. Só o gestor edita perfis.';
    erro.style.display = 'block';
    return;
  }
  closeModal('modal-perfil-bg');
  toast(
    PERFIS.editando ? 'Perfil atualizado. Quem está nele já segue as novas permissões.' : 'Perfil criado.',
    'success'
  );
  await perfisCarregar();
}

async function perfilApagar(id) {
  const p = PERFIS.lista.find(x => x.id === id);
  if (!p) return;
  const qtd = (document.getElementById('perfil-qtd-' + id) || {}).textContent || '0';
  if (
    !confirm(
      Number(qtd) > 0
        ? `${qtd} pessoa(s) estão neste perfil. Apagar devolve cada uma às marcas soltas do próprio cadastro. Continuar?`
        : `Apagar o perfil "${p.nome}"?`
    )
  )
    return;
  const res = await fetch(`${A1.rest('a1_perfis')}?id=eq.${id}`, { method: 'DELETE', headers: A1.headers() });
  if (!res.ok) {
    toast('Não foi possível apagar.', 'error');
    return;
  }
  toast('Perfil apagado.', 'warn');
  await perfisCarregar();
}

// Ponto de partida, não regra. Sai do catálogo, então não inventa chave.
async function perfisSemear() {
  const linhas = A1_PERFIS_MODELO.map(m => ({
    tenant_id: G.user.tenant_id,
    nome: m.nome,
    ativo: true,
    permissions: Object.fromEntries(
      m.permissoes
        // Só as permissões dos módulos que este cliente tem: semear marca de
        // módulo que ele não comprou seria guardar promessa que não se cumpre.
        .filter(k => {
          const d = A1_PERMISSOES.find(x => x.chave === k);
          return (
            d &&
            (!d.modulo ||
              d.modulo === 'repasse' ||
              (d.modulo === 'PRE_ANALISE' && G.temPA) ||
              (d.modulo === 'COMERCIAL' && G.temCO))
          );
        })
        .map(k => [k, true])
    )
  }));
  const res = await fetch(A1.rest('a1_perfis'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify(linhas)
  });
  if (!res.ok) {
    toast('Não foi possível criar os perfis.', 'error');
    return;
  }
  toast('Perfis criados. Ajuste cada um antes de vincular gente.', 'success');
  await perfisCarregar();
}

// Preenche um <select> de perfil. Usado pelos cadastros de gente.
export async function perfisParaSelect(sel, valor) {
  if (!sel) return;
  if (!PERFIS.lista.length) {
    // Carrega todos, inclusive os inativos: um cadastro pode estar vinculado a
    // um perfil que foi desligado, e a tela precisa poder dizer isso.
    const linhas = await fetch(`${A1.rest('a1_perfis')}?order=nome.asc`, { headers: A1.headers() })
      .then(r => (r.ok ? r.json() : []))
      .catch(() => []);
    PERFIS.lista = Array.isArray(linhas) ? linhas : [];
  }
  const ativos = PERFIS.lista.filter(p => p.ativo !== false);
  // Se a pessoa está num perfil que foi desativado, ele ainda aparece — marcado
  // como inativo. Deixar cair para "Sem perfil" apagaria o vínculo em silêncio
  // no primeiro salvamento, e o gestor nunca saberia que existiu.
  const inativo = valor && !ativos.some(p => p.id === valor) ? PERFIS.lista.find(p => p.id === valor) : null;
  sel.innerHTML =
    '<option value="">Sem perfil — usar as marcas abaixo</option>' +
    ativos.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('') +
    (inativo ? `<option value="${esc(inativo.id)}">${esc(inativo.nome)} (inativo)</option>` : '');
  sel.value = valor && (inativo || ativos.some(p => p.id === valor)) ? valor : '';
  // O cadastro está reabrindo: o que estava travado da vez anterior não vale
  // mais. Sem isto, abrir o corretor A depois do B gravaria as marcas de B.
  sel._marcas = null;
}

// ─── As caixas de permissão dos cadastros de gente ───────────────────────────
//
// Vêm todas do mesmo catálogo (src/shared/auth/permissoes.js), agrupadas por módulo, e só
// entram as dos módulos que ESTE cliente tem licenciado. Era o pedido: liberou
// Pré-análise no superadmin, as permissões de Pré-análise passam a aparecer no
// cadastro de todo mundo, sozinhas.
//
// `pular` são as chaves que aquele formulário já mostra em outro lugar — os
// cartões grandes de Gerente e de visão geral. Duas caixas para a mesma chave
// seriam duas respostas para a mesma pergunta, e quem lê o formulário no fim
// (Object.fromEntries) ficaria com a última.
export function permsMontar(idAlvo, classe, pular) {
  const alvo = document.getElementById(idAlvo);
  if (!alvo) return;
  const fora = new Set(pular || []);
  const grupos = perfisDisponiveis();
  alvo.innerHTML = [...grupos.entries()]
    .map(([mod, itens]) => {
      const uteis = itens.filter(i => !fora.has(i.chave));
      if (!uteis.length) return '';
      return `<div class="pf-grupo">
      <div class="pf-grupo-titulo">${esc(A1_ROTULO_MODULO[mod] || mod)}</div>
      ${uteis
        .map(
          i => `
        <label class="pf-item" title="${esc(i.ajuda)}">
          <input type="checkbox" class="${esc(classe)}" data-key="${esc(i.chave)}">
          <span><span class="pf-rotulo">${esc(i.rotulo)}</span>
            <span class="pf-ajuda">${esc(i.ajuda)}</span></span>
        </label>`
        )
        .join('')}
    </div>`;
    })
    .join('');
}

// Escolheu um perfil: as caixas passam a mostrar o que o PERFIL diz, travadas.
//
// Isto é só a tela. Quem decide de verdade é a1_perm() no banco, que resolve
// pelo perfil quando a pessoa tem um. As duas precisam concordar — se a tela
// mostrasse uma coisa e a API entregasse outra, o gestor confiaria na errada.
export function perfilAplicado(idsel, classe) {
  const sel = document.getElementById(idsel);
  if (!sel) return;
  const caixas = [...document.querySelectorAll('.' + classe)];
  const aviso = document.getElementById(idsel + '-aviso');
  const achado = sel.value ? PERFIS.lista.find(p => p.id === sel.value) : null;
  // Perfil desligado não manda em ninguém — é assim que a1_perm() e
  // a1RefreshPartnerPerms() resolvem, e a tela tem de dizer a mesma coisa.
  const perfil = achado && achado.ativo !== false ? achado : null;

  if (!perfil) {
    // Volta ao que o gestor tinha marcado antes de o perfil entrar.
    if (sel._marcas)
      caixas.forEach(c => {
        c.checked = !!sel._marcas[c.dataset.key];
      });
    sel._marcas = null;
    caixas.forEach(c => {
      c.disabled = false;
      const l = c.closest('label');
      if (l) l.classList.remove('pf-travado');
    });
    if (aviso)
      aviso.innerHTML = achado
        ? `O perfil <b>${esc(achado.nome)}</b> está inativo, então ele não manda em ` +
          'nada: valem as marcas abaixo. Reative-o em Configurações &rsaquo; Perfis ' +
          'de acesso para que volte a valer.'
        : 'Sem perfil, valem as marcas abaixo, uma a uma. ' +
          'Perfis são cadastrados em Configurações &rsaquo; Perfis de acesso.';
    return;
  }

  // Guarda as marcas próprias ANTES de sobrescrever a tela. É o que vai ser
  // gravado: se um dia o perfil for apagado, a pessoa volta ao que o gestor
  // havia marcado, e não a uma fotografia do perfil.
  if (!sel._marcas) sel._marcas = Object.fromEntries(caixas.map(c => [c.dataset.key, c.checked]));

  const perm = perfil.permissions || {};
  caixas.forEach(c => {
    c.checked = perm[c.dataset.key] === true;
    c.disabled = true;
    const l = c.closest('label');
    if (l) l.classList.add('pf-travado');
  });
  if (aviso)
    aviso.innerHTML =
      `Seguindo o perfil <b>${esc(perfil.nome)}</b>. ` +
      'As marcas abaixo ficam só para consulta — mudar o perfil muda todo mundo ' +
      'que está nele.';
}

// Carrega os perfis uma vez, para as listas de gente poderem dizer quem está
// em qual. Sem isto a coluna nasceria vazia até alguém abrir a tela de Perfis.
export async function perfisGarantir() {
  if (PERFIS.lista.length) return;
  const linhas = await fetch(`${A1.rest('a1_perfis')}?order=nome.asc`, { headers: A1.headers() })
    .then(r => (r.ok ? r.json() : []))
    .catch(() => []);
  PERFIS.lista = Array.isArray(linhas) ? linhas : [];
}

// A etiqueta do perfil na listagem. Quem olha a lista precisa saber de onde vem
// a permissão de cada um: sem isso, um corretor que "pode mais que o outro"
// vira mistério, e o gestor vai procurar a resposta nas marcas — onde ela não está.
export function perfilEtiqueta(id) {
  if (!id) return '';
  const p = PERFIS.lista.find(x => x.id === id);
  if (!p) return '';
  const off = p.ativo === false;
  return (
    `<div style="font-size:.66rem;font-weight:700;margin-top:.1rem;color:${off ? '#9A6008' : '#0d9488'}">` +
    `${esc(p.nome)}${off ? ' (perfil inativo — valem as marcas do cadastro)' : ''}</div>`
  );
}

// O que gravar no cadastro da pessoa. Com perfil escolhido, as caixas na tela
// são as do perfil: gravar aquilo apagaria as marcas próprias dela.
export function permsColetar(classe, idsel) {
  const sel = idsel ? document.getElementById(idsel) : null;
  if (sel && sel.value && sel._marcas) return { ...sel._marcas };
  return Object.fromEntries(
    [...document.querySelectorAll('.' + classe)].map(cb => [cb.dataset.key, cb.checked])
  );
}
