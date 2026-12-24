// ─── Repasse › Importar do PDF ───────────────────────────────────────────
// A ficha do CVCRM vira processo.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { closeModal, toast } from '../base.js';
import { populateFilterOptions } from '../dados.js';
import { G } from '../estado.js';
import { loadEmpreendimentos } from './cadastros/empreendimentos.js';
import { renderDashboard } from './dashboard.js';
import { renderList } from './listagem.js';
import { onEmprChange, openNewCase } from './novo-repasse.js';
import { renderKanban } from './quadro.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  handlePdfFile: el => handlePdfFile(el.files[0]),
  importFromPdf: () => importFromPdf(),
  pickPdfType: el => pickPdfType(el.dataset.type)
});

// ─── PDF ──────────────────────────────────────────────────────────────────────
function openPdfModal() {
  G.pdfData = null;
  G.pdfMode = null;
  document.getElementById('pdf-typesel').style.display = '';
  document.getElementById('pdf-zone').style.display = 'none';
  document.getElementById('pdf-processing').style.display = 'none';
  document.getElementById('pdf-preview').style.display = 'none';
  document.getElementById('btn-pdf-import').style.display = 'none';
  document.getElementById('pdf-input').value = '';
  document.getElementById('modal-pdf-bg').classList.remove('hidden');
}

function pickPdfType(type) {
  G.pdfMode = type;
  document.getElementById('pdf-typesel').style.display = 'none';
  document.getElementById('pdf-zone').style.display = '';
  const sub = document.getElementById('pdf-zone-sub');
  const title = document.querySelector('#modal-pdf-bg .modal-title');
  if (type === 'cvcrm') {
    if (sub) sub.textContent = 'Ficha de Pré-cadastro exportada do CVCRM';
    if (title) title.textContent = 'Importar Ficha de Pré-cadastro CVCRM';
  } else {
    if (sub) sub.textContent = 'Proposta bancária, análise ou contrato';
    if (title) title.textContent = 'Importar Proposta PDF';
  }
}

export async function handlePdfFile(file) {
  if (!file) return;
  if (!G.pdfMode) G.pdfMode = 'generic';
  document.getElementById('pdf-zone').style.display = 'none';
  document.getElementById('pdf-processing').style.display = '';
  try {
    // A biblioteca de PDF só desce agora, e do próprio sistema.
    const { textoDoPdf } = await import('../../../shared/utils/pdf-texto.js');
    const txt = await textoDoPdf(await file.arrayBuffer());
    const isCvcrm = G.pdfMode === 'cvcrm';
    G.pdfData = isCvcrm ? parseCvcrm(txt) : parsePdf(txt);
    document.getElementById('pdf-processing').style.display = 'none';
    document.getElementById('pdf-preview').style.display = '';
    document.getElementById('btn-pdf-import').style.display = '';
    document.getElementById('btn-pdf-import').textContent = isCvcrm ? 'Cadastrar cliente' : 'Importar dados';
    // mostra/oculta campos conforme o tipo
    document.getElementById('pdf-re-wrap').style.display = isCvcrm ? '' : 'none';
    document.getElementById('pdf-broker-wrap').style.display = isCvcrm ? '' : 'none';
    document.getElementById('pdf-partner-wrap').style.display = isCvcrm ? 'none' : '';
    document.getElementById('pdf-autonote').style.display = isCvcrm ? '' : 'none';
    document.getElementById('pdf-name').value = G.pdfData.name || '';
    document.getElementById('pdf-cpf').value = G.pdfData.cpf || '';
    document.getElementById('pdf-value').value = G.pdfData.value || '';
    document.getElementById('pdf-development').value = G.pdfData.development || '';
    document.getElementById('pdf-partner').value = G.pdfData.partner || '';
    document.getElementById('pdf-re').value = G.pdfData.imobiliaria || '';
    document.getElementById('pdf-broker').value = G.pdfData.broker || '';
  } catch (err) {
    document.getElementById('pdf-processing').style.display = 'none';
    document.getElementById('pdf-zone').style.display = '';
    toast('Erro PDF: ' + err.message, 'error');
  }
}

function parsePdf(text) {
  const d = {};
  const cpf = text.match(/\d{3}[.\s]\d{3}[.\s]\d{3}[-\s]\d{2}/);
  if (cpf) d.cpf = cpf[0].replace(/\s/g, '');
  const val = text.match(/R\$\s*[\d.,]+/);
  if (val) d.value = val[0].replace('R$', '').trim();
  const nome = text.match(
    /(?:NOME|PROPONENTE|CLIENTE)\s*[:\-]?\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-záéíóúâêôãõçÁ\s]{5,50})/i
  );
  if (nome) d.name = nome[1].trim();
  const empr = text.match(/(?:EMPREENDIMENTO|IMÓVEL)\s*[:\-]?\s*([^\n]{5,60})/i);
  if (empr) d.development = empr[1].trim();
  return d;
}

// Parser da Ficha de Pré-cadastro do CVCRM
function parseCvcrm(text) {
  const t = text
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const m = re => {
    const x = t.match(re);
    return x ? x[1].trim() : '';
  };
  const money = s => (s ? s.replace(/R\$\s*/, '').trim() : '');
  const d = {};
  d.name = m(/NOME\s*:?\s*(.+?)\s*(?:CPF|CNPJ|ATENDIMENTO)/i);
  d.cpf = (t.match(/\d{3}\.\d{3}\.\d{3}-\d{2}/) || t.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/) || [''])[0];
  d.atendimento = m(/ATENDIMENTO[^:]*:?\s*(\d{2,})/i);
  d.data_cadastro = m(/Data\s+Cadastro\s*:?\s*([0-9\/]+(?:\s*[àaÀ]s\s*[0-9hHmin:]+)?)/i);
  d.development = m(/Empreendimento\s*:?\s*(.+?)\s*Corretor/i);
  d.broker = m(/Corretor\s*:?\s*(.+?)\s*Imobili[áa]ria/i);
  d.imobiliaria = m(/Imobili[áa]ria\s*:?\s*(.+?)\s*Valor\s+Avalia/i);
  d.valor_avaliacao = money(m(/Valor\s+Avalia[çc][ãa]o\s*:?\s*(R\$\s*[\d.,]+)/i));
  d.valor_aprovado = money(m(/Valor\s+Aprovado\s*:?\s*(R\$\s*[\d.,]+)/i));
  d.valor_subsidio = money(m(/Valor\s+Subs[íi]dio\s*:?\s*(R\$\s*[\d.,]+)/i));
  d.valor_fgts = money(m(/Valor\s+do\s+FGTS\s*:?\s*(R\$\s*[\d.,]+)/i));
  d.saldo_devedor = money(m(/Saldo\s+devedor\s*:?\s*(R\$\s*[\d.,]+)/i));
  d.prazo = m(/Prazo\s+do\s+financiamento\s*:?\s*(\d+)/i);
  d.prestacao = money(m(/Valor\s+Presta[çc][ãa]o\s*:?\s*(R\$\s*[\d.,]+)/i));
  d.carta = m(/Carta\s+Cr[ée]dito\s*:?\s*([A-Za-zÀ-ÿ]+)/i);
  d.vencimento = m(/Vencimento\s+Aprova[çc][ãa]o\s*:?\s*([0-9\/]+)/i);
  d.renda = money(m(/Renda\s+Familiar[^:]*:?\s*(R\$\s*[\d.,]+)/i));
  d.value = d.valor_avaliacao || d.valor_aprovado || '';
  return d;
}

export function brToNum(s) {
  if (!s) return null;
  const n = parseFloat(
    String(s)
      .replace(/\./g, '')
      .replace(',', '.')
      .replace(/[^\d.]/g, '')
  );
  return isNaN(n) ? null : n;
}
function brDateToISO(s) {
  if (!s) return null;
  const x = String(s).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return x ? `${x[3]}-${x[2]}-${x[1]}` : null;
}

function importFromPdf() {
  if (!G.pdfData) return;
  if (G.pdfMode === 'cvcrm') {
    importCvcrmCase();
    return;
  }
  closeModal('modal-pdf-bg');
  openNewCase();
  setTimeout(() => {
    if (G.pdfData.name) document.getElementById('n-name').value = G.pdfData.name;
    if (G.pdfData.cpf) document.getElementById('n-cpf').value = G.pdfData.cpf;
    if (G.pdfData.development) {
      const devMatch = G.empreendimentos.find(
        d => d.name.toLowerCase() === G.pdfData.development.toLowerCase()
      );
      if (devMatch) {
        document.getElementById('n-development').value = devMatch.id;
        onEmprChange();
      }
    }
  }, 80);
}

// Importa a ficha CVCRM: cria empreendimento/imobiliária se faltarem e cadastra o cliente na etapa inicial
async function importCvcrmCase() {
  const btn = document.getElementById('btn-pdf-import');
  const name = document.getElementById('pdf-name').value.trim();
  const cpf = document.getElementById('pdf-cpf').value.trim();
  const devName = document.getElementById('pdf-development').value.trim();
  const imobName = document.getElementById('pdf-re').value.trim();
  const broker = document.getElementById('pdf-broker').value.trim();
  const value = brToNum(document.getElementById('pdf-value').value);
  if (!name) {
    toast('Nome do cliente não encontrado no PDF', 'error');
    return;
  }
  btn.disabled = true;
  btn.textContent = 'Importando...';
  const norm = s =>
    String(s || '')
      .toLowerCase()
      .trim();
  try {
    // 1. Empreendimento — cadastra automaticamente se não existir
    let devLabel = devName;
    if (devName) {
      if (!G.emprLoaded) await loadEmpreendimentos();
      let dev = G.empreendimentos.find(d => norm(d.name) === norm(devName));
      if (!dev) {
        const [created] = await fetch(A1.rest('a1_developments'), {
          method: 'POST',
          headers: A1.returnHeaders(),
          body: JSON.stringify({ tenant_id: G.user.tenant_id, name: devName, unit_count: 0, units: [] })
        })
          .then(r => r.json())
          .catch(() => [null]);
        if (created) {
          G.empreendimentos.push(created);
          G.empreendimentos.sort((a, b) => a.name.localeCompare(b.name));
          dev = created;
          toast(`Empreendimento "${devName}" cadastrado automaticamente`, 'info');
        }
      }
      devLabel = dev ? dev.name : devName;
    }
    // 2. Imobiliária — cadastra automaticamente se não existir
    if (imobName) {
      const imobs = await fetch(`${A1.rest('a1_partners')}?type=eq.imobiliaria&select=id,name`, {
        headers: A1.headers()
      })
        .then(r => r.json())
        .catch(() => []);
      const exists = Array.isArray(imobs) && imobs.some(i => norm(i.name) === norm(imobName));
      if (!exists) {
        const res = await fetch(A1.rest('a1_partners'), {
          method: 'POST',
          headers: A1.headers(),
          body: JSON.stringify({
            tenant_id: G.user.tenant_id,
            type: 'imobiliaria',
            name: imobName,
            is_active: true
          })
        }).catch(() => null);
        if (res && res.ok) toast(`Imobiliária "${imobName}" cadastrada automaticamente`, 'info');
        else toast(`A imobiliária "${imobName}" não foi cadastrada. Cadastre em Configurações.`, 'error');
      }
    }
    // 3. Etapa inicial ("início")
    const stage =
      G.stages.find(s => /in[ií]cio/i.test(s.name)) || G.stages.find(s => s.is_initial) || G.stages[0];
    // 4. Observações com os demais dados da ficha
    const p = G.pdfData,
      obs = [];
    if (p.atendimento) obs.push(`Atendimento Nº: ${p.atendimento}`);
    if (p.data_cadastro) obs.push(`Data cadastro (CVCRM): ${p.data_cadastro}`);
    if (p.valor_aprovado) obs.push(`Valor aprovado: R$ ${p.valor_aprovado}`);
    if (p.valor_subsidio) obs.push(`Valor subsídio: R$ ${p.valor_subsidio}`);
    if (p.prazo) obs.push(`Prazo financiamento: ${p.prazo}`);
    if (p.prestacao) obs.push(`Valor prestação: R$ ${p.prestacao}`);
    if (p.carta) obs.push(`Carta crédito: ${p.carta}`);
    if (p.renda) obs.push(`Renda familiar: R$ ${p.renda}`);
    const body = {
      tenant_id: G.user.tenant_id,
      module_key: 'repasse',
      client_name: name,
      client_cpf: cpf,
      development: devLabel,
      contract_value: value,
      real_estate_name: imobName,
      broker_name: broker,
      evaluation_expiry: brDateToISO(p.vencimento) || null,
      observations: obs.join('\n'),
      stage_id: stage?.id || null,
      stage_name: stage?.name || null,
      is_new: true,
      payload: {
        source: 'cvcrm',
        atendimento: p.atendimento,
        valor_aprovado: p.valor_aprovado,
        valor_subsidio: p.valor_subsidio,
        prazo: p.prazo,
        prestacao: p.prestacao,
        carta: p.carta,
        renda: p.renda,
        data_cadastro_cvcrm: p.data_cadastro,
        valores: {
          valor_previsto: p.valor_avaliacao || '',
          valor_divida: p.valor_aprovado || '',
          valor_subsidio: p.valor_subsidio || '',
          valor_fgts: p.valor_fgts || '',
          valor_contrato: p.valor_avaliacao || ''
        }
      }
    };
    const res = await fetch(A1.rest('a1_cases'), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => null);
    const created = Array.isArray(data) ? data[0] : null;
    if (created?.id) {
      G.cases.unshift(created);
      if (stage?.id) {
        fetch(A1.rest('a1_stage_history'), {
          method: 'POST',
          headers: A1.headers(),
          body: JSON.stringify({
            tenant_id: G.user.tenant_id,
            case_id: created.id,
            stage_id: stage.id,
            stage_name: stage.name,
            entered_at: new Date().toISOString()
          })
        });
        fetch(A1.rest('a1_events'), {
          method: 'POST',
          headers: A1.headers(),
          body: JSON.stringify({
            tenant_id: G.user.tenant_id,
            case_id: created.id,
            type: 'edit',
            description: 'Cliente importado da Ficha de Pré-cadastro CVCRM',
            actor_name: G.user.name
          })
        });
      }
      closeModal('modal-pdf-bg');
      renderKanban();
      renderList();
      renderDashboard();
      populateFilterOptions();
      toast(`Cliente "${name}" cadastrado na etapa ${stage?.name || 'inicial'}`, 'success');
    } else {
      toast('Erro ao cadastrar cliente', 'error');
    }
  } catch (e) {
    toast('Erro ao importar: ' + (e.message || e), 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Cadastrar cliente';
  }
}

// PDF drag zone
export const pdfZone = document.getElementById('pdf-zone');
