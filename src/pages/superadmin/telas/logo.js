// ─── Superadmin › Logo ───────────────────────────────────────────────────
// /superadmin/logo
import { acoes } from '../../../shared/ui/acoes.js';
import { toast } from '../base.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  clearLogoUpload: () => clearLogoUpload(),
  handleLogoFile: (el, ev) => handleLogoFile(ev),
  saveLogoUpload: () => saveLogoUpload()
});

// ─── Logo Upload ──────────────────────────────────────────────────────────────
export function initLogoUpload() {
  const saved = localStorage.getItem('a1_platform_logo');
  const preview = document.getElementById('logo-preview');
  const emptyMsg = document.getElementById('logo-empty-msg');
  if (saved) {
    preview.src = saved;
    preview.style.display = 'block';
    emptyMsg.style.display = 'none';
    document.getElementById('logo-clear-btn').style.display = 'inline-flex';
  } else {
    preview.style.display = 'none';
    emptyMsg.style.display = '';
    document.getElementById('logo-clear-btn').style.display = 'none';
  }
  document.getElementById('logo-save-btn').style.display = 'none';
  document.getElementById('logo-pending-data').value = '';
}

function handleLogoFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  document.getElementById('logo-file-name').textContent = file.name;
  const reader = new FileReader();
  reader.onload = ev => processLogoImage(ev.target.result);
  reader.readAsDataURL(file);
}

function processLogoImage(dataURL) {
  const img = new Image();
  img.onload = function () {
    const canvas = document.getElementById('logo-canvas');
    const maxH = 200;
    const scale = img.height > maxH ? maxH / img.height : 1;
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (document.getElementById('logo-rm-white').checked) {
      removeWhiteBg(ctx, canvas.width, canvas.height);
    }
    const processed = canvas.toDataURL('image/png');
    const preview = document.getElementById('logo-preview');
    preview.src = processed;
    preview.style.display = 'block';
    document.getElementById('logo-empty-msg').style.display = 'none';
    document.getElementById('logo-pending-data').value = processed;
    document.getElementById('logo-save-btn').style.display = 'inline-flex';
  };
  img.src = dataURL;
}

function removeWhiteBg(ctx, w, h) {
  const id = ctx.getImageData(0, 0, w, h);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2];
    if (r > 200 && g > 200 && b > 200) {
      // Gradual fade: the whiter the pixel the more transparent
      const whiteness = Math.min(r, g, b);
      d[i + 3] = Math.round(Math.max(0, (255 - whiteness) * 3.5));
    }
  }
  ctx.putImageData(id, 0, 0);
}

function saveLogoUpload() {
  const data = document.getElementById('logo-pending-data').value;
  if (!data) {
    toast('Selecione uma imagem primeiro.', 'error');
    return;
  }
  localStorage.setItem('a1_platform_logo', data);
  document.getElementById('logo-clear-btn').style.display = 'inline-flex';
  toast('Logo salva! Recarregue as outras páginas para ver.', 'success');
}

function clearLogoUpload() {
  localStorage.removeItem('a1_platform_logo');
  const preview = document.getElementById('logo-preview');
  preview.src = '';
  preview.style.display = 'none';
  document.getElementById('logo-empty-msg').style.display = '';
  document.getElementById('logo-save-btn').style.display = 'none';
  document.getElementById('logo-clear-btn').style.display = 'none';
  document.getElementById('logo-pending-data').value = '';
  document.getElementById('logo-file-input').value = '';
  document.getElementById('logo-file-name').textContent = 'PNG, SVG, JPG ou WebP';
  toast('Logo removida. Padrão restaurado.', 'info');
}

// ─── Load all ─────────────────────────────────────────────────────────────────

export function applyCustomLogo() {
  const logo = localStorage.getItem('a1_platform_logo');
  if (!logo) return;
  document.querySelectorAll('.hdr-logo svg, .left-logo svg, .auth-logo svg, .sa-logo svg').forEach(svg => {
    const img = document.createElement('img');
    img.src = logo;
    img.style.cssText = 'height:26px;width:auto;object-fit:contain;flex-shrink:0';
    svg.replaceWith(img);
  });
}
