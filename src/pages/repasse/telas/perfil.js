// ─── Repasse › Meu perfil ────────────────────────────────────────────────
// O correspondente edita os próprios dados; acesso, não.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { a1ShellNome } from '../../../shared/ui/modulo-shell.js';
import { expor } from '../../../shared/utils/expor.js';
import { closeModal, motivoDoErro, toast } from '../base.js';
import { G } from '../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openProfile
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  saveProfile: () => saveProfile()
});

async function openProfile() {
  profErr('');
  let p = {};
  try {
    // `extra` entra na consulta porque é lá que mora o vínculo com a
    // imobiliária (extra.imobiliaria_id). Sem ele, o campo abaixo nunca teria
    // o que mostrar.
    p = await fetch(`${A1.rest('a1_partners')}?id=eq.${G.user.id}&select=name,email,cpf,phone,extra`, {
      headers: A1.headers()
    })
      .then(r => r.json())
      .then(a => a[0] || {});
  } catch {}
  document.getElementById('prof-name').value = p.name || G.user.name || '';
  document.getElementById('prof-email').value = p.email || '';
  document.getElementById('prof-cpf').value = p.cpf || '';
  document.getElementById('prof-phone').value = p.phone || '';
  document.getElementById('prof-password').value = '';
  document.getElementById('modal-profile-bg').classList.remove('hidden');
  // Depois de abrir: a imobiliária custa mais uma consulta, e segurar o modal
  // por ela faria o corretor esperar pelo que já está pronto. O campo nasce
  // oculto, então não há piscar de valor errado.
  mostrarImobiliariaNoPerfil(p);
}

// Traduz extra.imobiliaria_id para o NOME da imobiliária e mostra o campo.
// O id é do banco; quem lê é uma pessoa. Mostrar "p1" seria pior que não
// mostrar nada — o corretor leria um código que não significa coisa alguma.
// Sem vínculo, ou com um vínculo que não resolve para nome nenhum (imobiliária
// apagada, por exemplo), o campo simplesmente não aparece.
async function mostrarImobiliariaNoPerfil(p) {
  const grupo = document.getElementById('prof-imob-group');
  const campo = document.getElementById('prof-imob');
  if (!grupo || !campo) return;
  grupo.style.display = 'none';
  campo.value = '';
  const id = p && p.extra && p.extra.imobiliaria_id;
  if (!id) return;
  let nome = '';
  try {
    nome = await fetch(`${A1.rest('a1_partners')}?id=eq.${encodeURIComponent(id)}&select=name`, {
      headers: A1.headers()
    })
      .then(r => r.json())
      .then(a => (a && a[0] && a[0].name) || '');
  } catch {}
  if (!nome) return;
  // .value, e não innerHTML: nome de cadastro não vira HTML em hipótese
  // alguma. A "Imob Alfa" da base de teste carrega uma carga de XSS em aspa
  // justamente para cobrar isso.
  campo.value = nome;
  grupo.style.display = '';
}
function profErr(m) {
  const e = document.getElementById('prof-err');
  if (e) {
    e.textContent = m || '';
    e.style.display = m ? 'block' : 'none';
  }
}
async function saveProfile() {
  profErr('');
  const name = document.getElementById('prof-name').value.trim();
  if (!name) {
    profErr('Informe seu nome.');
    return;
  }
  const payload = {
    name,
    email: document.getElementById('prof-email').value.trim() || null,
    phone: document.getElementById('prof-phone').value.trim() || null
  };
  const pwd = document.getElementById('prof-password').value;
  if (pwd && pwd.length < 8) {
    profErr('A nova senha deve ter ao menos 8 caracteres.');
    return;
  }
  const btn = document.getElementById('prof-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    const res = await fetch(A1.rpc('a1_atualizar_meu_perfil'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        p_nome: payload.name,
        p_email: payload.email,
        p_telefone: payload.phone,
        p_senha: pwd || null
      })
    });
    if (!res.ok) throw new Error(await motivoDoErro(res));
    G.user.name = name;
    try {
      const s = JSON.parse(localStorage.getItem('a1_user') || '{}');
      s.name = name;
      localStorage.setItem('a1_user', JSON.stringify(s));
    } catch {}
    // O cabeçalho é do casco. Aqui só se avisa que o nome mudou — e era esta
    // linha que ainda chamava todo parceiro de "Correspondente", inclusive o
    // corretor, que é o defeito que a1RotuloPapel existe para curar.
    a1ShellNome(name);
    // A troca de senha derruba a conta nos outros aparelhos. Dito aqui, não vira
    // "o sistema me deslogou sozinho" no celular.
    toast(
      pwd
        ? 'Perfil atualizado. Os outros aparelhos com esta conta vão pedir a senha nova.'
        : 'Perfil atualizado com sucesso.',
      'success'
    );
    closeModal('modal-profile-bg');
  } catch (e) {
    // "Tente novamente" nao ajuda quem foi barrado por regra: a pessoa tenta
    // de novo, e de novo, e nunca descobre o motivo.
    profErr(e.message || 'Erro ao salvar. Tente novamente.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}
