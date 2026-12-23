import { intervaloCampanha } from '../atendimento-conectores/limites.mjs';
import { criarEvolution } from '../atendimento-conectores/evolution.mjs';
import { criarCoexy, preencher } from '../atendimento-conectores/coexy.mjs';
import { enviarWhatsapp, ErroEnvio } from '../atendimento-conectores/rota.mjs';
import { modeloPermitido } from '../atendimento-conectores/modelos.mjs';
import { iguais } from '../asaas-webhook/handler.mjs';
import { runFlow, validateFlow, qualificationFields } from './flow.mjs';
import { validarQualificacao } from './qualificacao.mjs';
import { processarFila } from './fila.mjs';
import { destinoDaVolta, lerState, montarState, seloDaSessao } from './oauth.mjs';
import { authorization, calendar, digest, exchange, googleConfigured } from './google.ts';

const env = (name: string) => Deno.env.get(name) || '';
const base = env('SUPABASE_URL');
const origin = env('SIIMOB_ELIA_ORIGIN') || 'https://siimob.com';
const key = env('SUPABASE_SERVICE_ROLE_KEY');
const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
const cors = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-session-token, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin'
};
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: cors });
const eq = (value: string) => encodeURIComponent(value);
const uuid = (value: unknown) => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const clean = (value: unknown, length: number) =>
  typeof value === 'string' ? value.trim().slice(0, length) : '';

async function service(path: string, init: RequestInit = {}) {
  if (!base || !key) throw Error('Banco indisponível.');
  const result = await fetch(base + path, {
    ...init,
    headers: { ...headers, ...init.headers },
    signal: AbortSignal.timeout(12000)
  });
  if (!result.ok) throw Object.assign(Error('O banco recusou a operação.'), { status: result.status });
  const body = await result.text();
  return body ? JSON.parse(body) : null;
}
const read = (path: string) => service('/rest/v1/' + path);
const write = (path: string, method: string, data: unknown, prefer = 'return=minimal') =>
  service('/rest/v1/' + path, { method, body: JSON.stringify(data), headers: { Prefer: prefer } });
const rpc = (name: string, args = {}) => write('rpc/' + name, 'POST', args, 'return=representation');
const first = async (path: string) => (await read(path))?.[0];
const tenantFilter = (tenant: string) => 'tenant_id=eq.' + eq(tenant);
const configRow = (tenant: string) => first('a1_elia_config?' + tenantFilter(tenant));
const saveConfig = (tenant: string, data: Record<string, unknown>) =>
  write(
    'a1_elia_config?on_conflict=tenant_id',
    'POST',
    { tenant_id: tenant, ...data },
    'resolution=merge-duplicates,return=minimal'
  );
const evolution = criarEvolution({ url: env('SIIMOB_EVOLUTION_URL'), chave: env('SIIMOB_EVOLUTION_KEY') });
// WhatsApp oficial (Coexy): o principal. A Evolution fica de reserva (rota.mjs).
const coexy = criarCoexy({ chave: env('COEXY_API_KEY') });
const mimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

function attachment(value: any, tenant: string) {
  if (
    !value ||
    typeof value.path !== 'string' ||
    !value.path.startsWith(tenant + '/') ||
    !uuid(value.path.slice(tenant.length + 1)) ||
    !mimeTypes.includes(value.mime)
  )
    throw Error('Anexo inválido.');
  return { path: value.path, mime: value.mime, name: clean(value.name, 100) || 'Anexo' };
}

async function signed(file: any) {
  const data = await service('/storage/v1/object/sign/elia-private/' + file.path, {
    method: 'POST',
    body: JSON.stringify({ expiresIn: 300 })
  });
  if (typeof data?.signedURL !== 'string' || !data.signedURL.startsWith('/object/sign/'))
    throw Error('Anexo indisponível.');
  return base + '/storage/v1' + data.signedURL;
}

// Teto do dia para a simulação na chave da plataforma: é a única geração que
// alguém dispara à vontade, clicando. 100 dá para testar um fluxo inteiro.
const TETO_SIMULACAO = 100;
async function contarSimulacao(tenant: string) {
  let pode = true;
  try {
    pode = (await rpc('a1_ia_consumir', { p_tenant: tenant, p_teto: TETO_SIMULACAO })) === true;
  } catch (error) {
    // 404: a função ainda não existe neste banco (publicação em etapas); segue
    // sem teto, como era. Qualquer outro erro não libera gasto.
    if ((error as any)?.status !== 404) throw error;
  }
  if (!pode)
    throw Error('Limite de simulações de hoje atingido. Conecte a OpenAI da empresa nas Integrações.');
}

async function generate(tenant: string, config: any, input: string, simulacao = false) {
  const row = await first('a1_ia_conexoes?' + tenantFilter(tenant) + '&select=chave,modelo,ativo');
  const secret = row?.chave || env('SIIMOB_OPENAI_API_KEY');
  if (!secret || row?.ativo === false) throw Error('Configure a OpenAI nas Integrações.');
  if (simulacao && !row?.chave) await contarSimulacao(tenant);
  const knowledge = [
    config.treinamentos,
    config.produtos,
    config.empreendimentos?.map(({ titulo, descricao }: any) => ({ titulo, descricao }))
  ];
  const instructions = [
    'Você é ' + (config.nome || 'ELIA') + ', ' + (config.funcao || 'assistente imobiliária') + '.',
    'Ao qualificar um lead, identifique seu interesse, faixa de orçamento e prazo. Pergunte apenas o que estiver faltando.',
    'Use tom ' +
      (config.tom || 'normal') +
      ' e responda em português. Não invente dados nem confirme agendamentos sem execução.',
    config.comportamento || '',
    'Base da empresa: ' + JSON.stringify(knowledge).slice(0, 28000)
  ].join('\n');
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: modeloPermitido(row?.modelo, Boolean(row?.chave), 'gpt-4o-mini'),
      instructions,
      input,
      store: false,
      max_output_tokens: 800
    }),
    signal: AbortSignal.timeout(25000),
    redirect: 'error'
  });
  if (!response.ok) throw Error('A OpenAI recusou a execução.');
  const result = await response.json();
  const output = result.output
    ?.flatMap((item: any) => (item.type === 'message' ? item.content : []))
    .filter((item: any) => item.type === 'output_text')
    .map((item: any) => item.text)
    .join('\n')
    .trim();
  if (!output) throw Error('A OpenAI não retornou texto.');
  return output;
}

async function book(tenant: string, row: any, body: any, id: string) {
  if (!row?.google_refresh) throw Error('Conecte o Google Agenda.');
  const start = new Date(body.start);
  const end = new Date(body.end);
  if (
    !Number.isFinite(+start) ||
    !(+end > +start) ||
    +start <= Date.now() ||
    +end - +start > 8 * 3600000 ||
    !clean(body.title, 100)
  )
    throw Error('Informe um horário futuro, duração e título.');
  const calId = row.config.calendario || 'primary';
  const google = await calendar(row.google_refresh, calId);
  const busy = await google('/freeBusy', 'POST', {
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    items: [{ id: calId }]
  });
  const windows = Object.values(busy.calendars || {}) as any[];
  if (windows.length !== 1 || windows.some(item => item.errors?.length || item.busy?.length))
    throw Error('Horário indisponível.');
  const event = await google('?conferenceDataVersion=1', 'POST', {
    id,
    extendedProperties: { private: { siimob: 'elia' } },
    summary: clean(body.title, 100),
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    ...(body.meet === false
      ? {}
      : {
          conferenceData: {
            createRequest: { requestId: id, conferenceSolutionKey: { type: 'hangoutsMeet' } }
          }
        })
  });
  await write(
    'a1_elia_appointment?on_conflict=id',
    'POST',
    { id, tenant_id: tenant, calendar_id: calId, event },
    'resolution=merge-duplicates,return=minimal'
  );
  return event;
}

const updateJob = (id: string, data: unknown) => write('a1_elia_job?id=eq.' + eq(id), 'PATCH', data);
const done = (id: string, status: string, detail = '') =>
  updateJob(id, { status, detail, finished_at: new Date().toISOString() });
const retryAt = (id: string, time: string, payload?: unknown) =>
  updateJob(id, { status: 'queued', run_at: time, ...(payload ? { payload } : {}) });
class Deferred extends Error {
  until: string;
  constructor(until: string) {
    super('Envio adiado.');
    this.until = until;
  }
}
// Recusa definitiva, com o motivo que vai para o histórico da fila.
class Recusado extends Error {}

// O lead escreveu nas últimas 24 h? (janela da Meta para texto livre)
async function janelaAberta(tenant: string, caseId: string) {
  const conv = await first(
    'a1_atendimentos?' + tenantFilter(tenant) + '&case_id=eq.' + eq(caseId) + '&select=id'
  );
  if (!conv) return false;
  const desde = new Date(Date.now() - 86400000).toISOString();
  return Boolean(
    await first(
      'a1_atendimento_mensagens?' +
        tenantFilter(tenant) +
        '&atendimento_id=eq.' +
        eq(conv.id) +
        '&autor_tipo=eq.lead&externo=not.is.null&criado_em=gt.' +
        eq(desde) +
        '&select=id&limit=1'
    )
  );
}

async function send(
  job: any,
  lead: any,
  text: string,
  type: 'resposta' | 'iniciado' | 'campanha',
  file?: any,
  author = 'ELIA',
  modelo?: { nome: string; idioma: string; parametros: string[]; texto: string } | null
) {
  const tenant = job.tenant_id;
  const [wa, oficial] = await Promise.all([
    first('a1_whatsapp_conexoes?' + tenantFilter(tenant) + '&select=estado,instancia'),
    first(
      'a1_wa_oficial?' +
        tenantFilter(tenant) +
        '&select=status,phone_number_id,waba_id,channel_token,reserva_auto'
    )
  ]);
  const number = String(lead.client_phone || '').replace(/\D/g, '');
  const formatted = /^\d{10,11}$/.test(number || '') ? '55' + number : number;
  if (!formatted || !(modelo || text.trim())) throw new Recusado('Mensagem ou telefone inválido.');
  // Uma chave por mensagem desta execução: com ela a Coexy não manda duas vezes
  // o mesmo envio (coexy.mjs repete quando a resposta demora). O run_at entra
  // porque o mesmo job volta depois de uma espera do fluxo, com outra mensagem.
  job.envios = (job.envios || 0) + 1;
  let sent;
  try {
    sent = await enviarWhatsapp(
      {
        coexy,
        evolution,
        oficial,
        conexao: wa,
        uso: () => rpc('a1_wa_uso', { p_tenant: tenant }),
        pausar: (ate: string, motivo: string) =>
          rpc('a1_wa_pausar', { p_tenant: tenant, p_ate: ate, p_motivo: motivo }),
        falha: (canal: string) =>
          rpc('a1_wa_envio_falha', {
            p_tenant: tenant,
            p_tipo: type,
            p_atendimento: job.atendimento_id,
            p_canal: canal
          }),
        log: (m: string) => console.error(m)
      },
      {
        numero: formatted,
        tipo: type,
        janela: type === 'resposta' || (await janelaAberta(tenant, lead.id)),
        texto: file ? text.slice(0, 900) : text.slice(0, 4000),
        anexo: file ? { url: await signed(file), mime: file.mime, nome: file.name } : null,
        modelo: modelo || null,
        chave: `elia-${job.id}-${+new Date(job.run_at) || 0}-${job.envios}`
      }
    );
  } catch (error) {
    if (!(error instanceof ErroEnvio)) throw error;
    if (error.codigo === 'whatsapp_desconectado')
      throw new Deferred(new Date(Date.now() + 300000).toISOString());
    if (error.codigo === 'limite')
      throw new Deferred(String(error.extra.volta_em || new Date(Date.now() + 600000).toISOString()));
    if (error.codigo === 'fora_da_janela')
      throw new Recusado(
        'Fora da janela de 24 h do WhatsApp oficial: escolha um modelo aprovado ou ligue a reserva.'
      );
    if (error.extra.motivo === 'sem_confirmacao')
      throw new Recusado('O WhatsApp não confirmou o envio. Veja na conversa se a mensagem saiu.');
    throw new Recusado('O WhatsApp não aceitou a mensagem.');
  }
  await rpc('a1_wa_envio_ok', {
    p_tenant: tenant,
    p_atendimento: job.atendimento_id,
    p_corpo: (modelo ? modelo.texto : text).slice(0, 4000),
    p_autor: author,
    p_externo: sent.id,
    p_tipo: type,
    p_autor_tipo: 'ia',
    p_canal: sent.canal
  });
}

async function work(job: any) {
  const tenant = job.tenant_id;
  const scope = tenantFilter(tenant);
  const lead = await first(
    'a1_cases?' +
      scope +
      '&id=eq.' +
      eq(job.case_id) +
      '&module_key=eq.crm&select=id,client_name,client_phone'
  );
  if (!lead) return done(job.id, 'skipped', 'Lead removido.');
  if (job.campaign_id) {
    const campaign = await first('a1_elia_campaign?' + scope + '&id=eq.' + eq(job.campaign_id));
    if (campaign?.status === 'paused') return retryAt(job.id, new Date().toISOString());
    if (
      campaign?.status !== 'queued' ||
      !(await first(
        'a1_elia_consent?' +
          scope +
          '&case_id=eq.' +
          eq(lead.id) +
          '&phone=eq.' +
          eq(lead.client_phone || '') +
          '&select=case_id'
      ))
    ) {
      return done(job.id, 'skipped', 'Campanha cancelada ou consentimento revogado.');
    }
    const attempts = await read(
      'a1_elia_job?' +
        scope +
        '&campaign_id=eq.' +
        eq(campaign.id) +
        '&status=in.(sent,failed)&select=id&limit=500'
    );
    await write('a1_elia_campaign?id=eq.' + eq(campaign.id), 'PATCH', {
      next_at: new Date(Date.now() + intervaloCampanha(attempts.length + 1) * 1000).toISOString()
    });
    const nome = lead.client_name || '';
    const valores = Array.isArray(campaign.modelo?.parametros)
      ? campaign.modelo.parametros.map((v: string) => String(v).replace(/\{\{nome\}\}/g, nome || 'cliente'))
      : [];
    await send(
      job,
      lead,
      campaign.message.replace(/\{\{nome\}\}/g, nome),
      'campanha',
      campaign.modelo ? null : campaign.attachment,
      'ELIA',
      campaign.modelo
        ? {
            nome: campaign.modelo.nome,
            idioma: campaign.modelo.idioma,
            parametros: valores,
            texto: preencher(campaign.modelo.corpo || campaign.message, valores)
          }
        : null
    );
    return done(job.id, 'sent');
  }
  const row = await configRow(tenant);
  if (job.payload.reminder) {
    if (
      !row?.enabled ||
      !row.config.agendamento ||
      !row.google_refresh ||
      !(await first(
        'a1_elia_consent?' +
          scope +
          '&case_id=eq.' +
          eq(lead.id) +
          '&phone=eq.' +
          eq(lead.client_phone) +
          '&select=case_id'
      ))
    )
      return done(job.id, 'skipped', 'Lembrete desativado ou sem consentimento.');
    const appointment = await first('a1_elia_appointment?' + scope + '&id=eq.' + eq(job.payload.reminder));
    if (!appointment) return done(job.id, 'skipped', 'Compromisso cancelado.');
    const google = await calendar(row.google_refresh, appointment.calendar_id);
    const event = await google('/calendars/' + eq(appointment.calendar_id) + '/events/' + eq(appointment.id));
    const start = new Date(event.start?.dateTime);
    if (event.status === 'cancelled' || !(+start > Date.now()))
      return done(job.id, 'skipped', 'Compromisso encerrado.');
    const when = +start - (row.config.lembrete || 60) * 60000;
    if (when > Date.now() + 1000) return retryAt(job.id, new Date(when).toISOString());
    const date = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'short',
      timeStyle: 'short'
    }).format(start);
    await send(
      job,
      lead,
      'Lembrete: ' + event.summary + ' em ' + date + (event.hangoutLink ? '\n' + event.hangoutLink : ''),
      'iniciado'
    );
    return done(job.id, 'sent');
  }
  if (!row?.enabled || !row.config.canais?.includes('whatsapp'))
    return done(job.id, 'skipped', 'ELIA desativada no canal.');
  const conv = await first(
    'a1_atendimentos?' +
      scope +
      '&id=eq.' +
      eq(job.atendimento_id) +
      '&select=status,corretor_id,elia_ativa,versao'
  );
  if (!conv?.elia_ativa || conv.status !== 'aberta' || conv.corretor_id)
    return done(job.id, 'skipped', 'Atendimento humano.');
  const msg = await first(
    'a1_atendimento_mensagens?' + scope + '&id=eq.' + eq(job.message_id) + '&select=corpo,criado_em'
  );
  const recent = await read(
    'a1_atendimento_mensagens?' +
      scope +
      '&atendimento_id=eq.' +
      eq(job.atendimento_id) +
      '&tipo=eq.mensagem&order=criado_em.desc,id.desc&limit=10&select=id,autor_tipo,corpo,criado_em'
  );
  if (
    !msg ||
    recent.some(
      (item: any) => item.criado_em > msg.criado_em && ['lead', 'atendente'].includes(item.autor_tipo)
    )
  )
    return done(job.id, 'skipped', 'Conversa atualizada.');
  if (job.payload.flow && job.payload.flow !== JSON.stringify(row.flow))
    return done(job.id, 'skipped', 'Fluxo atualizado.');
  // Não deduza renda a partir de orçamento ou parcela. Só aceitamos respostas
  // acompanhadas de trecho literal escrito pelo lead, e o banco confere a
  // versão e se a ELIA ainda está atendendo antes de salvar.
  try {
    const prompt = [
      'Extraia exclusivamente dados explicitamente informados pelo lead, sem suposições.',
      'Responda somente JSON: cada chave pode conter {"valor":"texto","evidencia":"trecho literal escrito pelo lead"}.',
      'Chaves permitidas: nome, email, cpf, empreendimento, renda, cidade, tipo_imovel, quartos, orcamento, prazo, observacoes.',
      'Para nome, email e CPF, o valor deve ser idêntico ao trecho literal informado; não invente nem complete dados.',
      'Renda familiar só se o lead informar renda. Orçamento, valor do imóvel ou parcela não são renda.',
      'Use como evidência somente um trecho literal da última mensagem do lead; omita dados que não estejam nela.',
      'Não inclua campos ausentes. Não use falas da assistente como evidência.',
      JSON.stringify({ conversa: recent.toReversed() })
    ].join('\n');
    const extracao = validarQualificacao(await generate(tenant, row.config, prompt), [
      { autor_tipo: 'lead', corpo: msg.corpo }
    ]);
    if (Object.keys(extracao).length)
      await rpc('a1_elia_qualificacao', {
        p_tenant: tenant,
        p_atendimento: job.atendimento_id,
        p_versao: conv.versao,
        p_mensagem: job.message_id,
        p_dados: extracao
      });
  } catch {
    console.warn('Não foi possível atualizar a qualificação pela ELIA.');
  }
  let waiting = false;
  let externalEffect = false;
  try {
    const qualificationLead = row.flow.some((node: any) => node.type === 'qualification')
      ? await first(
          'a1_cases?' +
            scope +
            '&id=eq.' +
            eq(lead.id) +
            '&select=client_name,client_phone,client_email,client_cpf,payload'
        )
      : null;
    const qualification = qualificationLead
      ? {
          ...qualificationLead.payload?.qualificacao,
          nome: qualificationLead.client_name,
          telefone: qualificationLead.client_phone,
          email: qualificationLead.client_email,
          cpf: qualificationLead.client_cpf
        }
      : {};
    await runFlow(
      row.flow,
      { name: lead.client_name, message: msg.corpo, ...job.payload, qualification },
      {
        ai: (prompt: string) =>
          generate(tenant, row.config, JSON.stringify({ tarefa: prompt, conversa: recent.toReversed() })),
        send: async (message: string) => {
          const current = await first(
            'a1_atendimentos?' + scope + '&id=eq.' + eq(job.atendimento_id) + '&select=elia_ativa,versao'
          );
          if (!current?.elia_ativa || current.versao !== conv.versao)
            throw Error('A conversa saiu do atendimento ELIA.');
          const type = +new Date(msg.criado_em) > Date.now() - 86400000 ? 'resposta' : 'iniciado';
          if (
            type === 'iniciado' &&
            (!row.config.followup ||
              !(await first(
                'a1_elia_consent?' +
                  scope +
                  '&case_id=eq.' +
                  eq(lead.id) +
                  '&phone=eq.' +
                  eq(lead.client_phone || '') +
                  '&select=case_id'
              )))
          )
            throw Error('Follow-up sem autorização.');
          await send(job, lead, message, type, null, row.config.nome || 'ELIA');
          externalEffect = true;
        },
        wait: async (resume: string, minutes: number, output: string) => {
          if (!row.config.followup) throw Error('Follow-up desativado.');
          waiting = true;
          await retryAt(job.id, new Date(Date.now() + minutes * 60000).toISOString(), {
            resume,
            output,
            flow: JSON.stringify(row.flow)
          });
        },
        handoff: (note: string) =>
          rpc('a1_elia_handoff', {
            p_tenant: tenant,
            p_atendimento: job.atendimento_id,
            p_note: note || 'Encaminhado pela ELIA para atendimento humano.',
            p_stage: row.config.pipeline,
            p_partner: row.config.responsavel
          }),
        roulette: async (nodeId: string) => {
          const result = await rpc('a1_elia_roleta', {
            p_tenant: tenant,
            p_atendimento: job.atendimento_id,
            p_versao: conv.versao,
            p_mensagem: job.message_id,
            p_no: nodeId
          });
          if (result !== 'distribuido') throw Error('Distribuição não concluída: ' + result);
          return '';
        },
        agenda: async (value: string) => {
          if (!row.config.agendamento) throw Error('Agendamento pela ELIA desativado.');
          const data = JSON.parse(value);
          const event = await book(tenant, row, data, job.id.replaceAll('-', ''));
          externalEffect = true;
          if (row.config.lembrete > 0) {
            const time = +new Date(event.start.dateTime) - row.config.lembrete * 60000;
            if (time > Date.now())
              await write('a1_elia_job', 'POST', {
                tenant_id: tenant,
                case_id: lead.id,
                atendimento_id: job.atendimento_id,
                run_at: new Date(time).toISOString(),
                payload: { reminder: event.id }
              });
          }
          return event.hangoutLink || event.htmlLink || 'Agendamento criado.';
        }
      }
    );
  } catch (error) {
    if (externalEffect && error instanceof Deferred) throw Error('Execução parcial. Revise a conversa.');
    throw error;
  }
  if (!waiting) await done(job.id, 'sent');
}

async function execute(job: any) {
  try {
    await work(job);
  } catch (error) {
    if (
      error instanceof Deferred &&
      (job.campaign_id || Date.now() - new Date(job.run_at).getTime() < 86400000)
    ) {
      await retryAt(job.id, error.until);
    } else {
      await done(
        job.id,
        'failed',
        error instanceof Recusado
          ? error.message
          : 'A execução não foi concluída. Revise a configuração e a conversa.'
      );
    }
  }
}

const claim = async () => (await rpc('a1_elia_claim'))?.[0];
async function tick(request: Request) {
  const secret = env('SIIMOB_ELIA_WORKER_SECRET');
  if (!secret || !iguais(request.headers.get('authorization') || '', 'Bearer ' + secret))
    return json({ error: 'unauthorized' }, 401);
  const job = await claim();
  if (!job) return json({ processed: false });
  // O agendador (pg_net) espera só 3 s: responde e continua em segundo plano.
  const fila = processarFila({
    pegar: claim,
    executar: execute,
    primeiro: job,
    log: (m: string) => console.error(m)
  });
  const runtime = (globalThis as any).EdgeRuntime;
  if (typeof runtime?.waitUntil === 'function') runtime.waitUntil(fila);
  else await fila;
  return json({ processed: true });
}

function profile(input: any, tenant: string) {
  const records = (value: any) =>
    (Array.isArray(value) ? value : [])
      .slice(0, 40)
      .map(item => ({
        titulo: clean(item?.titulo, 120),
        descricao: clean(item?.descricao, 4000),
        fotos: (Array.isArray(item?.fotos) ? item.fotos : [])
          .slice(0, 10)
          .map((file: any) => attachment(file, tenant))
      }))
      .filter(item => item.titulo);
  return {
    nome: clean(input.nome, 100) || 'ELIA',
    funcao: clean(input.funcao, 100),
    tom: ['formal', 'normal', 'descontraída'].includes(input.tom) ? input.tom : 'normal',
    comportamento: clean(input.comportamento, 20000),
    canais: input.canais?.includes('whatsapp') ? ['whatsapp'] : [],
    treinamentos: records(input.treinamentos),
    produtos: records(input.produtos),
    empreendimentos: records(input.empreendimentos),
    imagens: records(input.imagens),
    agendamento: input.agendamento === true,
    lembrete: [0, 15, 30, 60, 1440].includes(Number(input.lembrete)) ? Number(input.lembrete) : 0,
    followup: input.followup === true,
    calendario: clean(input.calendario, 250) || 'primary',
    pipeline: uuid(input.pipeline) ? input.pipeline : null,
    responsavel: uuid(input.responsavel) ? input.responsavel : null
  };
}

Deno.serve(async request => {
  const url = new URL(request.url);
  try {
    // A volta do Google: só leva o navegador para a tela da ELIA (oauth.mjs).
    if (request.method === 'GET') return Response.redirect(destinoDaVolta(url, origin), 303);
    if (request.method === 'POST' && url.searchParams.get('worker') === '1') return await tick(request);
    if (request.headers.get('origin') !== origin) return json({ error: 'Origem inválida.' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json({ error: 'Método inválido.' }, 405);
    const token = request.headers.get('x-session-token') || '';
    const user =
      token && token.length <= 512 ? (await rpc('a1_conector_contexto', { p_token: token }))?.[0] : null;
    if (!user?.gestor || !(await rpc('a1_elia_admin', { p_token: token })))
      return json({ error: 'Acesso reservado à gestão do módulo Atendimento.' }, 403);
    const tenant = user.tenant_id;
    const scope = tenantFilter(tenant);
    const raw = await request.text();
    if (raw.length > 7100000) return json({ error: 'Arquivo muito grande.' }, 413);
    const body = JSON.parse(raw);
    const row = await configRow(tenant);
    switch (body.action) {
      case 'load': {
        const [campaigns, jobs, stages, partners] = await Promise.all([
          read(
            'a1_elia_campaign?' +
              scope +
              '&select=id,title,status,next_at,created_at&order=created_at.desc&limit=30'
          ),
          read(
            'a1_elia_job?' +
              scope +
              '&campaign_id=is.null&select=id,status,detail,run_at&order=run_at.desc&limit=15'
          ),
          read('a1_stages?' + scope + '&module_key=eq.crm&select=id,name&order=position'),
          read('a1_partners?' + scope + '&type=eq.corretor&select=id,name&order=name&limit=300')
        ]);
        return json({
          profile: row?.config || {},
          flow: row?.flow || [],
          enabled: row?.enabled || false,
          google: Boolean(row?.google_refresh),
          googleReady: googleConfigured,
          campaigns,
          jobs,
          stages,
          partners
        });
      }
      case 'save': {
        if (body.enabled || body.flow?.length) validateFlow(body.flow);
        const settings = profile(body.profile || {}, tenant);
        for (const [value, relation] of [
          [settings.pipeline, 'a1_stages'],
          [settings.responsavel, 'a1_partners']
        ]) {
          if (value && !(await first(relation + '?' + scope + '&id=eq.' + eq(value) + '&select=id')))
            throw Error('Etapa ou responsável inválido.');
        }
        await saveConfig(tenant, { config: settings, enabled: body.enabled === true, flow: body.flow || [] });
        return json({ ok: true });
      }
      case 'simulate': {
        const input = clean(body.message, 4000);
        if (!input) throw Error('Escreva uma mensagem de teste.');
        const trace: string[] = [];
        const output = await runFlow(
          body.flow,
          {
            message: input,
            name: 'Lead de teste',
            qualification: Object.fromEntries(
              qualificationFields.map((field: string) => [field, clean(body.qualification?.[field], 500)])
            )
          },
          {
            ai: async (task: string) =>
              generate(tenant, profile(body.profile || {}, tenant), JSON.stringify({ task, input }), true),
            send: (value: string) => trace.push('WhatsApp: ' + value),
            agenda: (value: string) => {
              trace.push('Agenda: ' + value);
              return 'Agendamento simulado';
            },
            wait: (_next: string, minutes: number) => trace.push('Aguardar ' + minutes + ' min'),
            handoff: (value: string) => trace.push('Atendimento humano: ' + value),
            continuar: () => trace.push('Faltam dados: continua com a ELIA na próxima mensagem do lead.'),
            roulette: (id: string) => {
              const node = body.flow.find((item: any) => item.id === id);
              const missing = node.fields.filter((field: string) => !clean(body.qualification?.[field], 500));
              trace.push(
                missing.length
                  ? 'Distribuição não realizada: dados obrigatórios faltando: ' + missing.join(', ')
                  : 'Distribuição pela roleta simulada; nenhum lead foi atribuído.'
              );
            }
          }
        );
        return json({ trace, output: typeof output === 'string' ? output : '' });
      }
      case 'upload': {
        if (!mimeTypes.includes(body.mime) || typeof body.data !== 'string' || body.data.length > 6990508)
          throw Error('Envie PNG, JPG, WebP ou PDF de até 5 MB.');
        const bytes = Uint8Array.from(atob(body.data), char => char.charCodeAt(0));
        if (bytes.length > 5242880 || !bytes.length) throw Error('Arquivo inválido.');
        const path = tenant + '/' + crypto.randomUUID();
        await service('/storage/v1/object/elia-private/' + path, {
          method: 'POST',
          body: bytes,
          headers: { 'Content-Type': body.mime }
        });
        return json(attachment({ path, mime: body.mime, name: body.name }, tenant));
      }
      case 'asset':
        return json({ url: await signed(attachment(body.file, tenant)) });
      case 'contacts': {
        const needle = clean(body.search, 80).replace(/[*,().%]/g, ' ');
        const contacts = await read(
          'a1_cases?' +
            scope +
            '&module_key=eq.crm&client_phone=not.is.null' +
            '&select=id,client_name,client_phone&order=client_name.asc&limit=100' +
            (needle ? '&client_name=ilike.*' + eq(needle) + '*' : '')
        );
        const ids = contacts.map((item: any) => item.id);
        const consent = ids.length
          ? await read(
              'a1_elia_consent?' + scope + '&select=case_id,phone&case_id=in.(' + ids.join(',') + ')'
            )
          : [];
        const allowed = new Map(consent.map((item: any) => [item.case_id, item.phone]));
        return json({
          contacts: contacts.map((item: any) => ({
            ...item,
            consent: allowed.get(item.id) === item.client_phone
          }))
        });
      }
      case 'consent': {
        const lead =
          uuid(body.id) &&
          (await first(
            'a1_cases?' + scope + '&module_key=eq.crm&id=eq.' + eq(body.id) + '&select=id,client_phone'
          ));
        if (!lead?.client_phone) throw Error('Contato inválido.');
        if (body.granted) {
          const evidence = clean(body.evidence, 500);
          if (!evidence) throw Error('Registre a origem do consentimento.');
          await write(
            'a1_elia_consent?on_conflict=tenant_id,case_id',
            'POST',
            {
              tenant_id: tenant,
              case_id: body.id,
              evidence,
              phone: lead.client_phone,
              recorded_at: new Date().toISOString()
            },
            'resolution=merge-duplicates,return=minimal'
          );
        } else await write('a1_elia_consent?' + scope + '&case_id=eq.' + eq(body.id), 'DELETE', null);
        return json({ ok: true });
      }
      case 'campaign': {
        const title = clean(body.title, 120);
        const message = clean(body.message, 4000);
        const file = body.file ? attachment(body.file, tenant) : null;
        // modelo aprovado pela Meta: a campanha sai pelo oficial fora da janela
        const m = body.modelo && typeof body.modelo === 'object' ? body.modelo : null;
        const modelo = m
          ? {
              nome: clean(m.nome, 60),
              idioma: clean(m.idioma, 8),
              corpo: clean(m.corpo, 1024),
              parametros: Array.isArray(m.parametros)
                ? m.parametros.slice(0, 20).map((v: unknown) => clean(v, 300))
                : []
            }
          : null;
        if (
          modelo &&
          (!/^[a-z0-9_]{1,60}$/.test(modelo.nome) ||
            !/^[a-z]{2}(_[A-Z]{2})?$/.test(modelo.idioma) ||
            !modelo.corpo ||
            file ||
            modelo.parametros.some((v: string) => !v))
        )
          throw Error('Confira o modelo da campanha (sem anexo e com todas as variáveis).');
        if (
          !title ||
          !message ||
          (file && message.length > 900) ||
          !Array.isArray(body.ids) ||
          !body.ids.length ||
          body.ids.length > 500 ||
          !body.ids.every(uuid)
        )
          throw Error('Confira título, texto, anexo e contatos.');
        const created = await rpc('a1_elia_start_campaign', {
          p_tenant: tenant,
          p_title: title,
          p_message: message,
          p_attachment: file,
          p_cases: body.ids
        });
        if (modelo && uuid(created))
          await write('a1_elia_campaign?' + scope + '&id=eq.' + eq(created), 'PATCH', { modelo });
        return json({ ok: true });
      }
      case 'campaignStatus': {
        if (!uuid(body.id) || !['queued', 'paused', 'cancelled'].includes(body.status))
          throw Error('Campanha inválida.');
        await write(
          'a1_elia_campaign?' + scope + '&id=eq.' + eq(body.id) + '&status=neq.cancelled',
          'PATCH',
          { status: body.status }
        );
        if (body.status === 'cancelled')
          await write(
            'a1_elia_job?' + scope + '&campaign_id=eq.' + eq(body.id) + '&status=eq.queued',
            'PATCH',
            { status: 'skipped', detail: 'Campanha cancelada.', finished_at: new Date().toISOString() }
          );
        return json({ ok: true });
      }
      case 'campaignJobs': {
        if (!uuid(body.id)) throw Error('Campanha inválida.');
        return json(
          await read(
            'a1_elia_job?' +
              scope +
              '&campaign_id=eq.' +
              eq(body.id) +
              '&select=id,status,detail,case_id,a1_cases(client_name)&limit=500'
          )
        );
      }
      case 'googleConnect': {
        // Só a tela que sabe concluir (googleComplete) manda este aviso. A antiga
        // iria ao Google e voltaria sem ninguém para terminar a conexão.
        if (body.retorno !== 'tela') throw Error('Atualize a página para conectar o Google Agenda.');
        const nonce = crypto.randomUUID();
        const link = authorization(montarState(nonce, user.slug));
        await saveConfig(tenant, {
          google_nonce: await seloDaSessao(digest, nonce, token),
          google_nonce_until: new Date(Date.now() + 600000).toISOString()
        });
        return json({ url: link });
      }
      case 'googleComplete': {
        const state = lerState(body.state);
        if (!state || typeof body.code !== 'string' || !body.code || body.code.length > 4096)
          throw Error('A volta do Google veio incompleta. Conecte de novo.');
        // Usa e apaga o código no mesmo comando: não serve duas vezes.
        const used = await write(
          'a1_elia_config?' +
            scope +
            '&google_nonce=eq.' +
            (await seloDaSessao(digest, state.nonce, token)) +
            '&google_nonce_until=gt.' +
            eq(new Date().toISOString()) +
            '&select=tenant_id',
          'PATCH',
          { google_nonce: null, google_nonce_until: null },
          'return=representation'
        );
        if (!used?.length)
          throw Error('A autorização expirou ou começou em outra sessão. Conecte de novo por aqui.');
        await saveConfig(tenant, { google_refresh: await exchange(body.code) });
        return json({ ok: true });
      }
      case 'googleDisconnect':
        await saveConfig(tenant, { google_refresh: null, google_nonce: null, google_nonce_until: null });
        return json({ ok: true });
      case 'googleEvents': {
        if (!row?.google_refresh) throw Error('Conecte o Google Agenda.');
        const google = await calendar(row.google_refresh, row.config.calendario || 'primary');
        const start = new Date(body.start);
        const end = new Date(body.end);
        if (!Number.isFinite(+start) || !(+end > +start) || +end - +start > 32 * 86400000)
          throw Error('Período inválido.');
        const search = new URLSearchParams({
          timeMin: start.toISOString(),
          timeMax: end.toISOString(),
          singleEvents: 'true',
          orderBy: 'startTime',
          maxResults: '250'
        });
        const data = await google('?' + search);
        return json(data.items || []);
      }
      case 'googleBook':
        return json(await book(tenant, row, body, crypto.randomUUID().replaceAll('-', '')));
      case 'googleCancel': {
        if (!/^[0-9a-f]{32}$/.test(body.id)) throw Error('Evento inválido.');
        const item = await first('a1_elia_appointment?' + scope + '&id=eq.' + eq(body.id));
        if (!item || !row?.google_refresh) throw Error('Evento indisponível.');
        const google = await calendar(row.google_refresh, item.calendar_id);
        await google('/calendars/' + eq(item.calendar_id) + '/events/' + eq(item.id), 'DELETE');
        await write('a1_elia_appointment?' + scope + '&id=eq.' + eq(item.id), 'DELETE', null);
        return json({ ok: true });
      }
      default:
        return json({ error: 'Ação inválida.' }, 400);
    }
  } catch (error) {
    return json(
      {
        error:
          error instanceof Error && !['TypeError', 'SyntaxError'].includes(error.name)
            ? error.message.slice(0, 150)
            : 'Não foi possível concluir.'
      },
      400
    );
  }
});
