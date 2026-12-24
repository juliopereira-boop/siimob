// @ts-check
// ─── Financeiro › Banco ──────────────────────────────────────────────────
// Leitura, gravação e o que acontece depois de cada uma.
import { A1 } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { hojeISO } from '../../shared/utils/datas.js';
import { aviso, brl, campo, fecharModal, motivo, somaDias } from './base.js';
import { desenhar } from './desenho.js';
import { G } from './estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnRegrasModelo: () =>
    executar(async () => {
      const r = await rpc('a1_fin_regras_modelo', {});
      aviso(`${r.regras} regra(s)-modelo criada(s). Ajuste os percentuais para a sua realidade.`);
    }, ''),
  fnExcluirRegra: el => {
    if (!confirm('Excluir esta regra? Comissões já calculadas não mudam.')) return;
    executar(async () => {
      const r = await fetch(`${A1.rest('a1_fin_regras')}?id=eq.${encodeURIComponent(el.dataset.id || '')}`, {
        method: 'DELETE',
        headers: A1.headers()
      });
      if (!r.ok) throw new Error(await motivo(r));
    }, 'Regra excluída.');
  },
  fnRecalcular: el =>
    executar(async () => {
      fecharModal();
      const r = await rpc('a1_fin_recalcular', { p_negocio: el.dataset.id });
      aviso(`${r.comissoes} comissão(ões) calculada(s).`);
    }, ''),
  fnLiberar: el =>
    executar(async () => {
      fecharModal();
      const r = await rpc('a1_fin_liberar_comissao', { p_comissao: el.dataset.id });
      aviso(`Comissão liberada: ${brl(r.valor)} em A pagar.`);
    }, ''),
  fnSalvarConfig: () =>
    executar(async () => {
      const prazo = Number(campo('fc-prazo'));
      if (!Number.isInteger(prazo) || prazo < 0 || prazo > 365) throw new Error('Prazo de 0 a 365 dias.');
      await gravar(
        'a1_fin_config',
        {
          tenant_id: (A1.user || {}).tenant_id,
          etapa_repasse: campo('fc-repasse') || null,
          etapa_registro: campo('fc-registro') || null,
          prazo_receber_dias: prazo,
          conta_padrao: campo('fc-conta') || null,
          atualizado_em: new Date().toISOString()
        },
        null,
        '?on_conflict=tenant_id'
      );
    }, 'Configurações salvas.')
});

// ─── Banco ───────────────────────────────────────────────────────────────────
export async function ler(/** @type {string} */ tabela, /** @type {string} */ consulta) {
  const r = await A1.buscarTudo(`${A1.rest(tabela)}?${consulta}`);
  return (r && r.linhas) || [];
}
export async function carregar() {
  if (!G.gestor) {
    G.minhas = await rpc('a1_fin_minhas_comissoes', {}).catch(() => []);
    return;
  }
  const [
    config,
    contas,
    categorias,
    negocios,
    participantes,
    regras,
    comissoes,
    lancamentos,
    parceiros,
    etapas
  ] = await Promise.all([
    ler('a1_fin_config', 'select=*'),
    ler('a1_fin_contas', 'select=*&order=criado_em.asc,id.asc'),
    ler('a1_fin_categorias', 'select=*&order=tipo.asc,nome.asc,id.asc'),
    ler('a1_fin_negocios', 'select=*&order=criado_em.desc,id.desc'),
    ler('a1_fin_participantes', 'select=*&order=negocio_id.asc'),
    ler('a1_fin_regras', 'select=*&order=criado_em.asc,id.asc'),
    ler('a1_fin_comissoes', 'select=*&order=criado_em.desc,id.desc'),
    ler('a1_fin_lancamentos', 'select=*&order=vencimento.asc,id.asc'),
    ler('a1_partners', 'select=id,name,type&order=name.asc,id.asc'),
    ler(
      'a1_stages',
      'select=id,name,module_key,position&module_key=in.(repasse,registro)&order=position.asc,id.asc'
    )
  ]);
  // Fase 2: uma falha aqui (tabela ainda não criada) não derruba a fase 1.
  const desde = somaDias(hojeISO(), -120);
  const f2 = (/** @type {Promise<any>} */ pr) => pr.catch(() => []);
  // Extrato: pendentes de qualquer data + o resto dos últimos 120 dias (duas
  // leituras: buscarTudo já usa o "or" da paginação).
  const [
    centros,
    carteiras,
    resumo,
    parcelasAbertas,
    cartCfg,
    empreendimentos,
    pendentes,
    recentes,
    extratos
  ] = await Promise.all([
    f2(ler('a1_fin_centros', 'select=*&order=nome.asc,id.asc')),
    f2(ler('a1_fin_carteiras', 'select=*&order=seq.desc,id.desc')),
    f2(rpc('a1_fin_carteiras_resumo', {})),
    // Para o fluxo de caixa. Só as abertas e sem lançamento: a parcela recebida
    // já tem o seu em a1_fin_lancamentos e contaria duas vezes. Leitura que
    // falha ou vem pela metade vira null: o fluxo avisa em vez de mostrar uma
    // previsão menor como se fosse a certa.
    A1.buscarTudo(
      `${A1.rest('a1_fin_parcelas')}?select=id,vencimento,valor&status=eq.aberta&lancamento_id=is.null&order=vencimento.asc,id.asc`
    )
      .then((/** @type {any} */ r) => (r && r.completo ? r.linhas : null))
      .catch(() => null),
    f2(ler('a1_fin_carteira_cfg', 'select=*')),
    f2(ler('a1_developments', 'select=id,name&order=name.asc,id.asc')),
    f2(ler('a1_fin_extrato_itens', 'select=*&status=eq.pendente&order=data.desc,id.desc')),
    f2(ler('a1_fin_extrato_itens', `select=*&status=neq.pendente&data=gte.${desde}&order=data.desc,id.desc`)),
    f2(
      ler(
        'a1_fin_extratos',
        'select=id,conta_id,arquivo,inicio,fim,itens,novos,criado_em&order=criado_em.desc,id.desc'
      )
    )
  ]);
  Object.assign(G, {
    centros,
    carteiras,
    resumo: new Map((Array.isArray(resumo) ? resumo : []).map((/** @type {any} */ r) => [r.carteira_id, r])),
    parcelasAbertas,
    cartCfg,
    empreendimentos,
    extrato: [...pendentes, ...recentes].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0)),
    extratos,
    config: config[0] || {},
    contas,
    categorias,
    negocios,
    participantes,
    regras,
    comissoes,
    lancamentos,
    parceiros,
    etapas
  });
}
export async function rpc(/** @type {string} */ fn, /** @type {any} */ args) {
  const r = await fetch(A1.rpc(fn), { method: 'POST', headers: A1.headers(), body: JSON.stringify(args) });
  if (!r.ok) throw new Error(await motivo(r));
  return r.json().catch(() => ({}));
}
export async function gravar(
  /** @type {string} */ tabela,
  /** @type {any} */ corpo,
  /** @type {string|null} */ id,
  extra = ''
) {
  const r = await fetch(
    id ? `${A1.rest(tabela)}?id=eq.${encodeURIComponent(id)}` : `${A1.rest(tabela)}${extra}`,
    {
      method: id ? 'PATCH' : 'POST',
      headers: extra
        ? A1.headers({ Prefer: 'resolution=merge-duplicates,return=representation' })
        : A1.returnHeaders(),
      body: JSON.stringify(corpo)
    }
  );
  if (!r.ok) throw new Error(await motivo(r));
  const linhas = await r.json().catch(() => []);
  if (id && (!Array.isArray(linhas) || !linhas.length))
    throw new Error('Não foi possível salvar (registro não encontrado ou travado).');
  return Array.isArray(linhas) ? linhas[0] : linhas;
}
export async function recarregar() {
  await carregar().catch(() => {});
  desenhar();
}
export async function executar(/** @type {() => Promise<any>} */ fn, /** @type {string} */ ok) {
  if (G.ocupado) return;
  G.ocupado = true;
  try {
    await fn();
    if (ok) aviso(ok);
  } catch (e) {
    aviso(/** @type {Error} */ (e).message, 'erro');
  } finally {
    G.ocupado = false;
    await recarregar();
  }
}
