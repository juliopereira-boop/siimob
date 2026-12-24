import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { a1GeralCarregar, a1GeralPermite } from '../../modules/configuracoes/regras-gerais.js';
import { A1 } from '../../shared/api/config.js';
import {
  a1RefreshPartnerPerms,
  a1RequireAuth,
  a1RequireModule,
  a1StartHeartbeat
} from '../../shared/auth/auth.js';
import { a1MontarShell, a1VistaDaURL } from '../../shared/ui/modulo-shell.js';
import { exporVariavel } from '../../shared/utils/expor.js';
import { carregar } from './dados.js';
import { G } from './estado.js';
import { perm, semAcessoAoModulo } from './regras.js';
import { abrirDossie } from './telas/dossie/dossie.js';
import { aplicarVista } from './telas/listagem.js';
import './telas/nova-venda.js';

exporVariavel('G', () => G);

async function init() {
  try {
    G.user = a1RequireAuth();
  } catch {
    return;
  }
  await a1RefreshPartnerPerms();
  G.user = A1.user || G.user;
  try {
    await a1RequireModule('COMERCIAL');
  } catch {
    return;
  }
  G.slug = A1.slug;

  // co_ver é a porta do módulo, e até agora ninguém a lia: a chave existia no
  // cadastro e não fazia nada. Licença do cliente e permissão da pessoa são
  // duas perguntas — a1RequireModule responde a primeira, esta responde a
  // segunda. A recusa que vale continua sendo do banco; isto evita a tela
  // montada e o "por que não aparece nada?".
  if (!perm('co_ver')) {
    semAcessoAoModulo();
    return;
  }
  // Quem manda na vista é o endereço, não um botão desta tela: assim o item do
  // menu, o link colado no WhatsApp e o "voltar" do navegador chegam no mesmo
  // lugar. São só duas — Andamento e Listagem —, iguais aos quadros antigos.
  G.vista = a1VistaDaURL();
  // A regra-mãe do cliente é lida ANTES de montar o shell, porque é ela que
  // decide se o botão de criar chega a existir. Sem licença ou sem a regra, o
  // elemento não nasce no DOM — não nasce escondido.
  G.geral = await a1GeralCarregar();
  const _podeVendaAvulsa = a1GeralPermite(G.geral, 'criar_venda_avulsa') && perm('co_editar');
  G.modulos =
    (await a1MontarShell(document.getElementById('shell'), {
      ativo: 'COMERCIAL',
      vista: G.vista,
      acoes: _podeVendaAvulsa
        ? '<button class="btn-hdr btn-hdr-primary" id="btn-venda-avulsa" data-acao="abrirVendaAvulsa">+ Nova Venda</button>'
        : ''
    })) || {};
  aplicarVista();
  a1StartHeartbeat('comercial');
  await carregar();
  // O deep link ?id= vem da Pré-análise, que manda o usuário direto ao negócio.
  // Vale em qualquer das duas vistas — o dossiê é um modal, não uma terceira tela.
  const id = new URLSearchParams(location.search).get('id');
  if (id) abrirDossie(id);
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape')
    document.querySelectorAll('.modal-bg:not(.hidden)').forEach(m => m.classList.add('hidden'));
});
init();
