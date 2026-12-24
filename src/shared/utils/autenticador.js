// @ts-check
// ─── App autenticador (TOTP): segredo, endereço e QR ─────────────────────────
//
// Usado pelo superadmin e pela verificação em duas etapas dos clientes. A conta
// do código é do banco (a1_sa_totp_codigo): aqui só se mostra o segredo.
import qrcode from 'qrcode-generator';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(/** @type {Uint8Array} */ b) {
  let bits = '';
  b.forEach(x => (bits += x.toString(2).padStart(8, '0')));
  let s = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) s += B32[parseInt(bits.slice(i, i + 5), 2)];
  return s;
}

/** 20 bytes aleatórios: em hex para o banco, em base32 para o app. */
export function gerarSegredo() {
  const b = crypto.getRandomValues(new Uint8Array(20));
  return { hex: [...b].map(x => x.toString(16).padStart(2, '0')).join(''), base32: base32(b) };
}

/** O segredo que o banco gerou (hex), como o app lê. */
export const base32DeHex = (/** @type {string} */ hex) =>
  base32(new Uint8Array((hex.match(/../g) || []).map(x => parseInt(x, 16))));

/** O endereço otpauth:// que o app lê no QR. `conta` é o nome que aparece lá. */
export function uriOtp(/** @type {string} */ segredo, conta = 'Superadmin') {
  const rotulo = encodeURIComponent('SIIMOB:' + conta.replace(/:/g, ' '));
  return `otpauth://totp/${rotulo}?secret=${segredo}&issuer=SIIMOB&algorithm=SHA1&digits=6&period=30`;
}

/** O QR code em SVG. */
export function qrSvg(/** @type {string} */ texto) {
  const q = qrcode(0, 'M');
  q.addData(texto);
  q.make();
  return q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
}

/** "ABCD EFGH ..." para digitar à mão, se a câmera não ajudar. */
export const segredoLegivel = (/** @type {string} */ b32) => b32.replace(/(.{4})/g, '$1 ').trim();
