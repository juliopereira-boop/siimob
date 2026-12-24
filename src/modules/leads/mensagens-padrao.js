// ─── As mensagens padrão que servem para o WhatsApp ──────────────────────
// Configurações › Leads › Mensagens padrão guarda WhatsApp e e-mail na mesma
// lista. A ficha do lead e a Central oferecem as de WhatsApp e as sem canal.

/**
 * @param {any} lista o que está gravado em a1_config (crm_cad_modelos_msg)
 * @returns {{name: string, corpo: string}[]}
 */
export function mensagensDeWhatsApp(lista) {
  return (Array.isArray(lista) ? lista : []).filter(
    m => m && m.name && m.corpo && m.active !== false && m.canal !== 'E-mail'
  );
}
