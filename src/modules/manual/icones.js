// @ts-check
// ─── Ícones das categorias do manual ─────────────────────────────────────────
// Os módulos usam o desenho da própria aba do sistema: quem procura "Repasse" no
// manual reconhece o que já vê no menu. A chave é o que vai para o banco.
import { A1_ICONES } from '../../shared/ui/icones.js';

/** @type {Record<string, [string, string]>} chave → [nome no superadmin, desenho] */
export const ICONES_MANUAL = {
  inicio: ['Início', '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-6h4v6"/>'],
  geral: ['Painel', A1_ICONES.geral],
  lead: ['Leads', A1_ICONES.lead],
  conversa: [
    'Conversa',
    '<path d="M21 11.5a8 8 0 0 1-8 8H4l1.8-3A8 8 0 1 1 21 11.5Z"/><path d="M9 10h7M9 13.5h4.5"/>'
  ],
  pre: ['Pré-análise', A1_ICONES.pre],
  disposicao: ['Disposição', A1_ICONES.disposicao],
  venda: ['Venda', A1_ICONES.venda],
  repasse: ['Repasse', A1_ICONES.repasse],
  registro: ['Registro', A1_ICONES.registro],
  locacao: ['Locação', A1_ICONES.locacao],
  financeiro: ['Financeiro', A1_ICONES.financeiro],
  config: ['Configurações', A1_ICONES.config],
  workflow: ['Workflow', A1_ICONES.fluxo],
  integracao: [
    'Integrações',
    '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0Z"/><path d="M12 17v4"/>'
  ],
  escudo: ['Segurança', A1_ICONES.escudo],
  novidade: [
    'Novidades',
    '<path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5l-5.4 3 1.2-6-4.5-4.2 6.1-.7Z"/>'
  ],
  livro: [
    'Livro',
    '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 21H20v-3"/><path d="M8.5 7.5h7M8.5 11h5"/>'
  ]
};

/** @param {string|null|undefined} chave @param {number=} tam */
export function iconeManual(chave, tam) {
  const d = (ICONES_MANUAL[chave || ''] || ICONES_MANUAL.livro)[1];
  const t = tam || 22;
  return `<svg viewBox="0 0 24 24" width="${t}" height="${t}" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}
