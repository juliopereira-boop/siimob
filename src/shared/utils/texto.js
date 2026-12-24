// ─── Escapar texto do banco antes de pôr na tela ─────────────────────────────
//
// POR QUE ESTE ARQUIVO EXISTE
// Cada tela tinha o seu esc(), e eram quatro versões: só duas escapavam a aspa
// simples. Num atributo entre aspas simples (title='...'), um nome com ' abria
// caminho para injetar marcação. Uma função só, a mais segura, importada por
// todas as telas.
//
// Vale para conteúdo e para valor de atributo, inclusive os data-* que levam
// os argumentos de uma ação (src/shared/ui/acoes.js): o navegador decodifica o
// atributo e a função recebe o texto exatamente como veio do banco. Antes, com
// onclick="abrir('${...}')", o texto ia para dentro de uma string JavaScript e
// precisava de um segundo escape (escJs), que saiu junto com os onclick.

// Ausente vira vazio; 0 e false continuam aparecendo (String(x || '') engolia
// o zero, e a tela mostrava em branco um dado que era 0).
export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── Cor vinda do banco, para dentro de style="" ─────────────────────────────
// A cor de etapa, de flag e de situação é texto: quem tem sessão pode gravar o
// que quiser na coluna. Dentro de style, esc() não basta (url(...) continuaria
// valendo) e sem nada a aspa fecha o atributo e o resto vira marcação. Só passa
// o que TEM FORMA de cor (#rgb a #rrggbbaa, ou um nome como "red"); o resto vira
// a cor padrão. Cor esquisita é detalhe visual; cor que executa script é a
// sessão de quem abriu o quadro.
export function cor(v, padrao) {
  const t = String(v == null ? '' : v).trim();
  return /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/.test(t) ? t : padrao || '#0E8C7F';
}

// ─── Arquivo embutido (os anexos antigos, em base64) ─────────────────────────
// Os documentos antes do Storage moram no próprio processo como data:... e vão
// para um href. O campo é texto livre: "javascript:" ali executa no clique, e
// data:text/html abre uma página escrita por quem gravou. Só PDF e imagem
// passam; qualquer outra coisa devolve vazio, e a tela diz que não abre.
export function arquivoEmbutido(u) {
  const s = String(u == null ? '' : u).trim();
  return /^data:(application\/pdf|image\/(png|jpe?g|webp|gif));base64,[A-Za-z0-9+/=\s]*$/i.test(s) ? s : '';
}

/**
 * CPF com pontos, que é como o embaçado da LGPD o reconhece. O que não tem 11
 * dígitos volta como veio: quem põe na tela passa por esc().
 * @param {string|null|undefined} cpf
 */
export function fmtCpf(cpf) {
  const d = String(cpf || '').replace(/\D/g, '');
  return d.length === 11
    ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
    : String(cpf || '');
}
