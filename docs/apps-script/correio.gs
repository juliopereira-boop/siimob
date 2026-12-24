/**
 * Correio do SIIMOB: envia os e-mails de senha pela conta Google do SIIMOB.
 * Como instalar: LEIA-ME.md, nesta pasta.
 *
 * O endereço deste script é público. O que protege é a assinatura: só passa o
 * pedido assinado com o SEGREDO que está nas propriedades do script (e nos
 * segredos do Supabase), feito há menos de 5 minutos e nunca visto antes.
 */
function doPost(e) {
  var trava = LockService.getScriptLock();
  try {
    var segredo = PropertiesService.getScriptProperties().getProperty('SEGREDO');
    if (!segredo || segredo.length < 32) return responder({ ok: false, erro: 'sem_segredo' });
    var pedido = JSON.parse(e.postData.contents);
    var corpo = String(pedido.corpo || '');
    if (!iguais(assinar(corpo, segredo), String(pedido.assinatura || ''))) {
      return responder({ ok: false, erro: 'assinatura' });
    }
    var m = JSON.parse(corpo);
    if (Math.abs(Date.now() - Number(m.em)) > 5 * 60 * 1000) return responder({ ok: false, erro: 'vencido' });
    trava.waitLock(10000);
    var vistos = CacheService.getScriptCache();
    if (!m.id || vistos.get(m.id)) return responder({ ok: false, erro: 'repetido' });
    vistos.put(m.id, '1', 900);
    trava.releaseLock();
    // Um destinatário por pedido: vírgula viraria envio em massa.
    if (!/^[^@\s,;<>"]+@[^@\s,;<>"]+$/.test(String(m.para || ''))) return responder({ ok: false, erro: 'destinatario' });
    if (MailApp.getRemainingDailyQuota() < 1) return responder({ ok: false, erro: 'cota_do_dia', restante: 0 });
    MailApp.sendEmail({
      to: m.para,
      subject: String(m.assunto || 'SIIMOB').slice(0, 200),
      body: String(m.texto || ''),
      htmlBody: String(m.html || ''),
      name: 'SIIMOB'
    });
    return responder({ ok: true, restante: MailApp.getRemainingDailyQuota() });
  } catch (erro) {
    return responder({ ok: false, erro: 'falha: ' + String((erro && erro.message) || erro).slice(0, 80) });
  }
}

function assinar(texto, segredo) {
  return Utilities.computeHmacSha256Signature(texto, segredo, Utilities.Charset.UTF_8)
    .map(function (b) {
      return ('0' + (b & 255).toString(16)).slice(-2);
    })
    .join('');
}

// Compara até o fim: parar na primeira diferença contaria quantas letras batem.
function iguais(a, b) {
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function responder(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Rode uma vez pelo editor: pede a permissão de envio e mostra a cota do dia. */
function autorizar() {
  Logger.log('Envios que restam hoje: ' + MailApp.getRemainingDailyQuota());
}

/** Rode uma vez pelo editor: cria o segredo e mostra no registro, para copiar. */
function criarSegredo() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SEGREDO')) {
    p.setProperty('SEGREDO', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  }
  Logger.log('CORREIO_SEGREDO = ' + p.getProperty('SEGREDO'));
}
