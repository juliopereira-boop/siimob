// ─── Editor de Workflow › Esteira padrão ─────────────────────────────────
// Para o dia 1 não ser uma tela vazia.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { toast } from '../base.js';
import { load } from '../dados.js';
import { WF_USER, stages } from '../estado.js';
import { drv, ehEsteira } from '../modulos.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  semearEsteira: () => semearEsteira()
});

// ─── Esteira padrão, para o dia 1 não ser uma tela vazia ─────────────────────
// Cliente que acabou de receber o módulo abre o quadro sem nenhuma situação: não
// há para onde mover processo, e a tela não explica isso sozinha. Este é um
// ponto de partida do mercado, não uma regra — o gestor renomeia, corta e liga
// o que quiser depois.
//
// NADA nasce com ação entre módulos nem em modo automático. Semear automação
// ligada na conta de quem ainda está desenhando o fluxo é o tipo de erro que só
// aparece depois de já ter criado registro em outro módulo.
const WF_PADRAO = {
  pa: [
    { nome: 'Nova', flag: 'INICIAL', cor: '#6366f1', sla: 4 },
    { nome: 'Em análise', flag: null, cor: '#0ea5e9', sla: 24 },
    { nome: 'Pendência', flag: 'PENDENTE', cor: '#f59e0b', sla: 48 },
    { nome: 'Aprovada', flag: 'APROVADO', cor: '#22c55e', sla: null },
    { nome: 'Reprovada', flag: 'REPROVADO', cor: '#ef4444', sla: null },
    { nome: 'Cancelada', flag: 'CANCELADO', cor: '#6B827D', sla: null }
  ],
  co: [
    { nome: 'Proposta', flag: 'INICIAL', cor: '#6366f1', sla: 24 },
    { nome: 'Negociação', flag: null, cor: '#8b5cf6', sla: 72 },
    { nome: 'Contrato', flag: null, cor: '#0ea5e9', sla: 48 },
    { nome: 'Contrato assinado', flag: 'CONTRATO_ASSINADO', cor: '#22c55e', sla: null },
    { nome: 'Cancelado', flag: 'CANCELADO', cor: '#ef4444', sla: null }
  ]
};

async function semearEsteira() {
  const d = drv(),
    tipo = d.tipo;
  const modelo = WF_PADRAO[tipo] || [];
  if (!modelo.length) return;

  const linhas = modelo.map((m, i) => ({
    tenant_id: WF_USER.tenant_id,
    nome: m.nome,
    flag: m.flag,
    cor: m.cor,
    ordem: i,
    sla_horas: m.sla,
    ativo: true,
    pos_x: 60 + (i % 4) * 270,
    pos_y: 80 + Math.floor(i / 4) * 200
  }));
  const res = await fetch(A1.rest(d.tabelaNo), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify(linhas)
  });
  if (!res.ok) {
    toast('Não foi possível criar a esteira. Confira se você é gestor.', 'error');
    return;
  }
  const criadas = await res.json();
  if (!Array.isArray(criadas) || !criadas.length) {
    await load();
    return;
  }

  // Liga em sequência, e deixa as terminais alcançáveis de qualquer lugar:
  // cancelar e reprovar acontecem a qualquer momento, não só no fim da fila.
  const TERMINAIS = ['REPROVADO', 'CANCELADO', 'ENCERRADO'];
  const ordenadas = criadas.slice().sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  const terminais = ordenadas.filter(x => TERMINAIS.includes(x.flag));
  const fluxo = ordenadas.filter(x => !terminais.includes(x));
  const ligacoes = [];
  for (let i = 0; i < fluxo.length - 1; i++)
    ligacoes.push({ tenant_id: WF_USER.tenant_id, ...d.novaLigacao(fluxo[i].id, fluxo[i + 1].id) });
  terminais.forEach(t => ligacoes.push({ tenant_id: WF_USER.tenant_id, ...d.novaLigacao(null, t.id) }));

  if (ligacoes.length) {
    await fetch(A1.rest(d.tabelaLigacao), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify(ligacoes)
    }).catch(() => {});
  }
  await load();
  toast('Esteira padrão criada. Ajuste à vontade.', 'success');
}

// O quadro vazio precisa dizer o que fazer. Sem isso, o gestor vê um fundo
// pontilhado e nenhuma pista de que o módulo depende dele para funcionar.
export function pintarVazio() {
  const antigo = document.getElementById('wf-vazio');
  if (antigo) antigo.remove();
  if (stages.length) return;
  const div = document.createElement('div');
  div.id = 'wf-vazio';
  div.style.cssText =
    'position:absolute;left:60px;top:80px;max-width:460px;background:#0d1117;' +
    'border:1px solid rgba(255,255,255,.1);border-radius:.75rem;padding:1.5rem;z-index:5';
  div.innerHTML = `
    <div style="font-size:.9rem;font-weight:800;color:#f0f4ff;margin-bottom:.5rem">
      Este módulo ainda não tem esteira</div>
    <div style="font-size:.78rem;color:#8892a4;line-height:1.55;margin-bottom:1.1rem">
      Sem situações cadastradas o módulo abre, mas não funciona: não há para onde
      mover um processo. Comece pelo desenho padrão e ajuste com o cliente —
      nada aqui é definitivo, e nenhuma automação nasce ligada.
    </div>
    <div style="display:flex;gap:.5rem;flex-wrap:wrap">
      ${ehEsteira() ? '<button class="btn btn-primary" id="wf-semear" data-acao="semearEsteira">Criar esteira padrão</button>' : ''}
      <button class="btn btn-ghost" data-acao="openNewStage">Criar do zero</button>
    </div>`;
  document.getElementById('wf-canvas').appendChild(div);
}
