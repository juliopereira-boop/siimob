// ─── O carteiro: e-mail pelo Apps Script da conta do SIIMOB ──────────────────
//
// Custo zero: quem envia é a conta Google do SIIMOB (docs/apps-script/correio.gs),
// dentro da cota diária dela. O endereço do script é público por natureza, então
// cada pedido vai assinado (HMAC-SHA256) com um segredo que só a função e o
// script têm, com hora e número: sem assinatura, vencido ou repetido, o script
// recusa. O segredo nunca viaja.
//
// Para trocar de provedor um dia, só este arquivo muda.

/** Texto para dentro do HTML do e-mail. */
export const escHtml = v =>
  String(v ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

export async function assinar(texto, segredo) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey(
    'raw',
    enc.encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(texto))))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

const URL_SCRIPT = /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;

/** Devolve {ok, erro, restante}. Não lança: quem chama decide o que dizer. */
export function criarCorreio({ url, segredo, fetch: buscar = fetch, agora = () => Date.now() }) {
  return async function enviar({ para, assunto, html, texto }) {
    if (!URL_SCRIPT.test(url || '') || String(segredo || '').length < 32) {
      return { ok: false, erro: 'nao_configurado', restante: null };
    }
    const corpo = JSON.stringify({ em: agora(), id: crypto.randomUUID(), para, assunto, html, texto });
    try {
      // O Apps Script responde com um desvio para outro endereço do Google; o
      // fetch segue sozinho.
      const r = await buscar(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ corpo, assinatura: await assinar(corpo, segredo) }),
        signal: AbortSignal.timeout(25000)
      });
      const t = await r.text();
      let d = null;
      try {
        d = JSON.parse(t);
      } catch {
        // Página do Google em vez de JSON: script sem permissão ou não publicado.
        return { ok: false, erro: `resposta_inesperada_${r.status}`, restante: null };
      }
      return {
        ok: d?.ok === true,
        erro: d?.ok === true ? null : String(d?.erro || 'recusado').slice(0, 120),
        restante: Number.isInteger(d?.restante) ? d.restante : null
      };
    } catch (e) {
      return { ok: false, erro: e?.name === 'TimeoutError' ? 'demorou' : 'rede', restante: null };
    }
  };
}

const moldura = (
  titulo,
  miolo
) => `<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;background:#f3f5f4;padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:10px;font-family:Arial,Helvetica,sans-serif;color:#0b211e">
<tr><td style="background:#04201d;border-radius:10px 10px 0 0;padding:18px 28px;color:#ffffff;font-size:18px;font-weight:bold">SIIMOB</td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.55">
<h1 style="margin:0 0 14px;font-size:20px;line-height:1.3">${escHtml(titulo)}</h1>
${miolo}</td></tr></table></td></tr></table></body></html>`;

const primeiro = nome =>
  String(nome || '')
    .trim()
    .split(/\s+/)[0] || 'Olá';

export function cartaSenha({ nome, empresa, link }) {
  return {
    assunto: 'Redefinir sua senha do SIIMOB',
    html: moldura(
      'Crie uma senha nova',
      `<p>${escHtml(primeiro(nome))}, recebemos um pedido para trocar a senha do seu acesso em <b>${escHtml(empresa)}</b>.</p>
<p style="margin:22px 0"><a href="${escHtml(link)}" style="background:#0e8c7f;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;display:inline-block">Criar senha nova</a></p>
<p>O link vale por 30 minutos e só pode ser usado uma vez.</p>
<p style="color:#5b6f6b;font-size:13px">Não foi você? Ignore este e-mail: sua senha continua a mesma.</p>`
    ),
    texto: `${primeiro(nome)}, recebemos um pedido para trocar a senha do seu acesso em ${empresa}.\n\nCrie a senha nova aqui (vale 30 minutos, uma vez só):\n${link}\n\nNão foi você? Ignore este e-mail: sua senha continua a mesma.`
  };
}

export function cartaCodigo({ nome, empresa, codigo }) {
  return {
    assunto: `${codigo} é o seu código do SIIMOB`,
    html: moldura(
      'Confirme seu e-mail',
      `<p>${escHtml(primeiro(nome))}, digite este código no SIIMOB para usar este e-mail na recuperação da sua senha em <b>${escHtml(empresa)}</b>:</p>
<p style="margin:22px 0;font-size:30px;font-weight:bold;letter-spacing:6px">${escHtml(codigo)}</p>
<p>O código vale por 15 minutos.</p>
<p style="color:#5b6f6b;font-size:13px">Não foi você? Ignore este e-mail e não passe o código a ninguém.</p>`
    ),
    texto: `${primeiro(nome)}, seu código do SIIMOB é ${codigo} (vale 15 minutos).\n\nEle confirma este e-mail para recuperar sua senha em ${empresa}.\n\nNão foi você? Ignore este e-mail e não passe o código a ninguém.`
  };
}

export function cartaAviso({ nome, empresa, oQue }) {
  const frase = `${oQue} do seu acesso ao SIIMOB em `;
  return {
    assunto: `${oQue} do seu acesso ao SIIMOB`,
    html: moldura(
      `${oQue} do seu acesso`,
      `<p>${escHtml(primeiro(nome))}, ${escHtml(frase.charAt(0).toLowerCase() + frase.slice(1))}<b>${escHtml(empresa)}</b>.</p>
<p>Se foi você, não precisa fazer nada.</p>
<p><b>Se não foi você</b>, avise agora o gestor da sua empresa.</p>`
    ),
    texto: `${primeiro(nome)}, ${frase.charAt(0).toLowerCase() + frase.slice(1)}${empresa}.\n\nSe foi você, não precisa fazer nada. Se não foi, avise agora o gestor da sua empresa.`
  };
}
