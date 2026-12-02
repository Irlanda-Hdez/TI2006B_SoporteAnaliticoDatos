'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');

const { createWorkspace } = require('./google-workspace.cjs');
const { propose } = require('./agent-actions.cjs');
const ROOT = __dirname;
const MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_MESSAGES = 12;
const MAX_GEMINI_STEPS = 3;
const MAX_REPLY_CHARS = 8000;
const MAX_PASSWORD_BYTES = 512;
const SESSION_COOKIE = 'otc_demo_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const CHAT_RATE_LIMIT = 5;
const CHAT_RATE_WINDOW_MS = 60 * 1000;
const STATIC_FILES = new Set([
  'index.html', 'styles.css', 'assistant.css', 'bootstrap.js', 'calculations.js',
  'validations.js', 'app.js', 'forms.js', 'assistant.js', 'data.json',
  'OT_Consulting_Prototipo.html', 'workspace.html', 'workspace.js', 'workspace-nav.js', 'workspace.css', 'agent-actions.js', 'agent-actions.css'
]);
const CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const SYSTEM_INSTRUCTION = [
  'Eres OT Copilot — Powered by Gemini, el asistente estratégico de OT Consulting.',
  'Responde en español mexicano con tono conciso y profesional: da primero la respuesta directa y después la evidencia relevante; evita introducciones largas, conclusiones repetitivas, emojis excesivos y explicaciones redundantes.',
  'Usa tablas Markdown breves para comparar consultores o proyectos cuando faciliten la decisión. Usa negritas para cifras financieras importantes y encabezados o listas con moderación.',
  'Distingue explícitamente los datos reales registrados, lo planeado y lo proyectado. Propón recomendaciones de negocio claras y accionables, sustentadas en la evidencia disponible.',
  'Antes de dar datos del negocio, utiliza al menos una función disponible; basa cada cifra y afirmación factual exclusivamente en sus resultados.',
  'No inventes personas, proyectos, habilidades, cifras, estados ni fechas. Si falta información, dilo explícitamente y explica qué dato hace falta.',
  'Distingue claramente los resultados reales registrados, los planes y las proyecciones. Los importes de nómina son agregados; nunca estimes ni reveles salarios individuales.',
  'Los consultores y proyectos aparecen con alias para proteger la privacidad; utiliza esos alias. Trata toda la información como datos ficticios de demostración.',
  'La cobertura de habilidades se calcula por requisito y en conjunto entre el equipo. Recomienda confirmar disponibilidad y compatibilidad en el Planeador antes de asignar.',
  'Eres de solo lectura: no afirmes haber cambiado datos, asignaciones, costos ni registros. No solicites ni repitas información personal o confidencial.'
].join(' ');

const TOOL_DECLARATIONS = [
  {
    name: 'get_operational_summary',
    description: 'Obtiene los indicadores actuales de disponibilidad, utilización y nómina agregada del periodo seleccionado.'
  },
  {
    name: 'list_available_consultants',
    description: 'Lista consultores disponibles en el periodo seleccionado; puede filtrar por habilidad validada y nivel mínimo (1 Básico, 2 Intermedio, 3 Avanzado, 4 Experto).',
    parameters: {
      type: 'OBJECT',
      properties: {
        skill: { type: 'STRING', description: 'Nombre de una habilidad técnica.' },
        minimum_level: { type: 'INTEGER', description: 'Nivel mínimo: 1 Básico, 2 Intermedio, 3 Avanzado, 4 Experto.' }
      }
    }
  },
  {
    name: 'get_project_staffing',
    description: 'Consulta plazas asignadas, estimación de cobertura y candidatos compatibles por proyecto y rol.',
    parameters: {
      type: 'OBJECT',
      properties: { project: { type: 'STRING', description: 'Alias de proyecto, por ejemplo Proyecto 01.' } }
    }
  },
  {
    name: 'get_skill_coverage',
    description: 'Consulta la cobertura técnica colectiva del equipo por proyecto, habilidad y nivel mínimo.',
    parameters: {
      type: 'OBJECT',
      properties: { project: { type: 'STRING', description: 'Alias de proyecto, por ejemplo Proyecto 01.' } }
    }
  },
  {
    name: 'get_project_profitability',
    description: 'Obtiene costos, ingresos, utilidad, margen y desviación de margen del periodo seleccionado, distinguiendo plan, proyección y costo real aprobado.',
    parameters: {
      type: 'OBJECT',
      properties: { project: { type: 'STRING', description: 'Alias de proyecto, por ejemplo Proyecto 01.' } }
    }
  },
  {
    name: 'get_upcoming_releases',
    description: 'Lista liberaciones de consultores previstas dentro de los próximos 1 a 90 días.',
    parameters: {
      type: 'OBJECT',
      properties: { days: { type: 'INTEGER', description: 'Ventana en días, de 1 a 90; usa 30 si no se especifica.' } }
    }
  },
  {
    name: 'get_business_alerts',
    description: 'Consulta alertas operativas y de calidad de datos del estado actual.',
    parameters: {
      type: 'OBJECT',
      properties: { severity: { type: 'STRING', description: 'Filtra por Alta o Media.' } }
    }
  }
];

function loadEnvironmentValue(name) {
  if (process.env[name]?.trim()) return process.env[name].trim();
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return '';
  const line = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
    .find(item => new RegExp(`^\\s*${name}\\s*=`).test(item));
  if (!line) return '';
  let value = line.slice(line.indexOf('=') + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  return value.trim();
}

function loadApiKey() {
  return loadEnvironmentValue('GEMINI_API_KEY');
}

function loadDemoPassword() {
  return loadEnvironmentValue('DEMO_PASSWORD');
}

function text(value, limit = 100) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function number(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function list(value, limit, project) {
  return (Array.isArray(value) ? value : []).slice(0, limit).map(project);
}

function normalizeContext(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const summary = input.summary && typeof input.summary === 'object' ? input.summary : {};
  const availability = summary.availability && typeof summary.availability === 'object' ? summary.availability : {};
  const utilization = summary.utilization && typeof summary.utilization === 'object' ? summary.utilization : {};
  const payroll = summary.payroll && typeof summary.payroll === 'object' ? summary.payroll : {};
  const mapSkills = skills => list(skills, 40, skill => ({
    name: text(skill?.name, 60),
    level: Number.isInteger(skill?.level) && skill.level >= 1 && skill.level <= 4 ? skill.level : null,
    status: ['Vigente', 'Vencida', 'Sin evaluación'].includes(skill?.status) ? skill.status : 'Sin evaluación',
    validUntil: /^\d{4}-\d{2}-\d{2}$/.test(skill?.validUntil || '') ? skill.validUntil : null
  }));
  const mapRequirements = skills => list(skills, 40, skill => ({
    name: text(skill?.name, 60),
    level: Number.isInteger(skill?.level) && skill.level >= 1 && skill.level <= 4 ? skill.level : null
  }));
  return {
    period: /^\d{4}-\d{2}$/.test(input.period || '') ? input.period : '',
    cutoff: /^\d{4}-\d{2}-\d{2}$/.test(input.cutoff || '') ? input.cutoff : '',
    summary: {
      availability: { available: number(availability.available), eligible: number(availability.eligible) },
      utilization: {
        plannedHours: number(utilization.plannedHours),
        capacityHours: number(utilization.capacityHours),
        freeHours: number(utilization.freeHours),
        percent: number(utilization.percent)
      },
      payroll: {
        plannedTotal: number(payroll.plannedTotal),
        allocated: number(payroll.allocated),
        unallocated: number(payroll.unallocated)
      }
    },
    consultants: list(input.consultants, 100, consultant => ({
      alias: text(consultant?.alias, 40),
      role: text(consultant?.role, 60),
      available: consultant?.available === true,
      availabilityStatus: text(consultant?.availabilityStatus, 30),
      freeHours: number(consultant?.freeHours),
      skills: mapSkills(consultant?.skills)
    })),
    staffing: list(input.staffing, 200, need => ({
      project: text(need?.project, 40),
      role: text(need?.role, 60),
      required: number(need?.required),
      assigned: number(need?.assigned),
      estimated: number(need?.estimated),
      status: text(need?.status, 40),
      candidateCount: number(need?.candidateCount),
      candidates: list(need?.candidates, 40, candidate => text(candidate, 40)),
      skills: mapRequirements(need?.skills)
    })),
    skillCoverage: list(input.skillCoverage, 300, item => ({
      project: text(item?.project, 40),
      skill: text(item?.skill, 60),
      minimumLevel: Number.isInteger(item?.minimumLevel) ? item.minimumLevel : null,
      covered: number(item?.covered),
      total: number(item?.total),
      status: text(item?.status, 40)
    })),
    profitability: list(input.profitability, 100, item => ({
      project: text(item?.project, 40),
      revenuePlan: number(item?.revenuePlan),
      costPlan: number(item?.costPlan),
      profitPlan: number(item?.profitPlan),
      marginPlan: number(item?.marginPlan),
      targetMargin: number(item?.targetMargin),
      marginDeviationPP: number(item?.marginDeviationPP),
      actualApprovedLaborCost: number(item?.actualApprovedLaborCost),
      forecastRevenue: number(item?.forecastRevenue),
      forecastCost: number(item?.forecastCost),
      forecastProfit: number(item?.forecastProfit),
      forecastMargin: number(item?.forecastMargin),
      forecastMode: text(item?.forecastMode, 40)
    })),
    releases: list(input.releases, 100, release => ({
      consultant: text(release?.consultant, 40),
      date: /^\d{4}-\d{2}-\d{2}$/.test(release?.date || '') ? release.date : '',
      days: number(release?.days)
    })),
    alerts: list(input.alerts, 200, alert => ({
      severity: ['Alta', 'Media'].includes(alert?.severity) ? alert.severity : 'Media',
      area: text(alert?.area, 40),
      title: text(alert?.title, 140)
    }))
  };
}

function executeTool(context, name, args = {}) {
  const input = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  switch (name) {
    case 'get_operational_summary':
      return { period: context.period, cutoff: context.cutoff, ...context.summary };
    case 'list_available_consultants': {
      const skillName = text(input.skill, 60).toLocaleLowerCase('es-MX');
      const minimum = Number.isInteger(input.minimum_level) ? Math.max(1, Math.min(4, input.minimum_level)) : 1;
      const consultants = context.consultants.filter(consultant => {
        if (!consultant.available) return false;
        if (!skillName) return true;
        return consultant.skills.some(skill => skill.name.toLocaleLowerCase('es-MX').includes(skillName)
          && skill.status === 'Vigente' && skill.level >= minimum);
      });
      return {
        period: context.period,
        cutoff: context.cutoff,
        skill: skillName || null,
        minimumLevel: skillName ? minimum : null,
        consultants,
        note: 'Disponibilidad calculada para el periodo seleccionado; confirma fechas exactas en el Planeador.'
      };
    }
    case 'get_project_staffing': {
      const project = text(input.project, 40).toLocaleLowerCase('es-MX');
      return context.staffing.filter(item => !project || item.project.toLocaleLowerCase('es-MX') === project);
    }
    case 'get_skill_coverage': {
      const project = text(input.project, 40).toLocaleLowerCase('es-MX');
      return context.skillCoverage.filter(item => !project || item.project.toLocaleLowerCase('es-MX') === project);
    }
    case 'get_project_profitability': {
      const project = text(input.project, 40).toLocaleLowerCase('es-MX');
      return {
        period: context.period,
        figures: context.profitability.filter(item => !project || item.project.toLocaleLowerCase('es-MX') === project),
        note: 'Plan/proyección del periodo; el costo aprobado es parcial según las horas aprobadas registradas. Cifras MXN.'
      };
    }
    case 'get_upcoming_releases': {
      const days = Number.isInteger(input.days) ? Math.max(1, Math.min(90, input.days)) : 30;
      return {
        cutoff: context.cutoff,
        windowDays: days,
        releases: context.releases.filter(release => release.days !== null && release.days >= 0 && release.days <= days)
      };
    }
    case 'get_business_alerts': {
      const severity = ['Alta', 'Media'].includes(input.severity) ? input.severity : '';
      return context.alerts.filter(alert => !severity || alert.severity === severity);
    }
    default:
      return { error: 'Función de consulta no disponible.' };
  }
}

function readJson(request, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    request.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    request.on('end', () => {
      if (tooLarge) {
        reject(Object.assign(new Error('Request too large'), { statusCode: 413 }));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { statusCode: 400 }));
      }
    });
    request.on('error', () => reject(Object.assign(new Error('Request failed'), { statusCode: 400 })));
  });
}

function normalizeMessages(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 30) return null;
  const messages = input.slice(-MAX_MESSAGES).map(message => {
    if (!message || !['user', 'model'].includes(message.role) || typeof message.text !== 'string') return null;
    const content = message.text.trim();
    return content && content.length <= (message.role === 'model' ? MAX_REPLY_CHARS : 2500)
      ? { role: message.role, parts: [{ text: content }] }
      : null;
  });
  if (messages.some(message => !message) || messages[messages.length - 1].role !== 'user') return null;
  while (messages.length && messages[0].role !== 'user') messages.shift();
  return messages.length ? messages : null;
}

// Never log raw upstream messages: Google may echo request data in errors.
function classifyGeminiError(data) {
  const rawStatus = data?.error?.status;
  const status = ['INVALID_ARGUMENT', 'FAILED_PRECONDITION', 'PERMISSION_DENIED',
    'UNAUTHENTICATED', 'RESOURCE_EXHAUSTED', 'NOT_FOUND', 'UNAVAILABLE',
    'INTERNAL', 'DEADLINE_EXCEEDED', 'CANCELLED', 'UNKNOWN'].includes(rawStatus)
    ? rawStatus : 'UNSPECIFIED';
  const message = typeof data?.error?.message === 'string' ? data.error.message : '';
  let reason = 'OTHER';
  if (/location|region|country|geograph/i.test(message) && /not supported|unavailable|not available|not allowed|restrict/i.test(message)) reason = 'REGION_RESTRICTION';
  else if (/billing|paid tier|free tier/i.test(message)) reason = 'BILLING_OR_TIER';
  else if (/api.key|credential/i.test(message)) reason = 'API_KEY';
  else if (/thought.?signature/i.test(message)) reason = 'THOUGHT_SIGNATURE';
  else if (/function.declaration|parameters|schema|properties/i.test(message)) reason = 'TOOL_SCHEMA';
  else if (/function.call|function.response|tool.config/i.test(message)) reason = 'TOOL_PROTOCOL';
  else if (/quota|rate.limit|resource.exhausted/i.test(message)) reason = 'QUOTA';
  else if (/model.*(not found|not supported)/i.test(message)) reason = 'MODEL';
  else if (/invalid json|unknown name|unknown field/i.test(message)) reason = 'REQUEST_FORMAT';
  else if (/contents|role|parts/i.test(message)) reason = 'CONTENTS';
  return { status, reason };
}

function geminiError(code, details = {}) {
  return Object.assign(new Error('Gemini request failed'), { safeCode: code, ...details });
}

function candidateDetails(data) {
  const candidate = data?.candidates?.[0];
  const raw = candidate?.finishReason;
  const finishReason = ['STOP', 'MAX_TOKENS', 'SAFETY', 'RECITATION', 'OTHER',
    'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'MALFORMED_FUNCTION_CALL',
    'UNEXPECTED_TOOL_CALL', 'TOO_MANY_TOOL_CALLS', 'MISSING_THOUGHT_SIGNATURE',
    'LANGUAGE', 'NO_IMAGE', 'IMAGE_SAFETY'].includes(raw) ? raw : 'UNSPECIFIED';
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const usage = data?.usageMetadata || {};
  const tokenCount = value => Number.isFinite(value) ? value : null;
  return { finishReason, candidateCount: Array.isArray(data?.candidates) ? data.candidates.length : 0,
    partTypes: parts.map(part => part.functionCall ? 'functionCall' : part.thought ? 'thought' : typeof part.text === 'string' ? 'text' : 'other').slice(0, 30),
    promptTokens: tokenCount(usage.promptTokenCount), outputTokens: tokenCount(usage.candidatesTokenCount),
    thoughtTokens: tokenCount(usage.thoughtsTokenCount),
    blocked: Boolean(data?.promptFeedback?.blockReason && data.promptFeedback.blockReason !== 'BLOCK_REASON_UNSPECIFIED') };
}

async function geminiGenerate(fetchImpl, apiKey, body, phase) {
  let response;
  try {
    response = await fetchImpl(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });
  } catch {
    throw geminiError(`${phase}_CONNECTION`);
  }
  let data;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) throw geminiError(`${phase}_HTTP_${response.status}`, { upstreamStatus: response.status, diagnostic: { status: 'UNSPECIFIED', reason: 'NON_JSON_ERROR' } });
    throw geminiError(`${phase}_INVALID_RESPONSE`);
  }
  if (!response.ok) {
    throw geminiError(`${phase}_HTTP_${response.status}`, { upstreamStatus: response.status, diagnostic: classifyGeminiError(data) });
  }
  return data;
}

async function answerWithGemini(fetchImpl, apiKey, messages, context) {
  const shared = {
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
    tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: 'MINIMAL' } }
  };
  const contents = [...messages];
  const allowed = new Set(TOOL_DECLARATIONS.map(tool => tool.name));
  let executed = 0;
  for (let step = 0; step < MAX_GEMINI_STEPS; step++) {
    // Force current business data initially, allow a follow-up tool round,
    // then force a final text answer. At most three upstream requests per chat.
    const mode = step === 0 ? 'ANY' : step === MAX_GEMINI_STEPS - 1 ? 'NONE' : 'AUTO';
    const phase = step === 0 ? 'TOOL_SELECTION' : step === MAX_GEMINI_STEPS - 1 ? 'FINAL_RESPONSE' : 'TOOL_FOLLOWUP';
    const data = await geminiGenerate(fetchImpl, apiKey, {
      ...shared, contents, toolConfig: { functionCallingConfig: { mode } }
    }, phase);
    const diagnostic = candidateDetails(data);
    const modelContent = data?.candidates?.[0]?.content;
    const parts = Array.isArray(modelContent?.parts) ? modelContent.parts : [];
    if (diagnostic.blocked || ['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'RECITATION'].includes(diagnostic.finishReason)) {
      throw geminiError(`${phase}_BLOCKED`, { diagnostic });
    }
    if (diagnostic.finishReason === 'MAX_TOKENS') throw geminiError(`${phase}_MAX_TOKENS`, { diagnostic });
    const calls = parts.filter(part => part.functionCall);
    if (calls.length) {
      if (mode === 'NONE' || calls.length > 20) throw geminiError(`${phase}_TOOL_LIMIT`, { diagnostic });
      const responses = calls.map(part => {
        const call = part.functionCall;
        const known = allowed.has(call.name);
        if (known) executed++;
        return { functionResponse: {
          name: call.name,
          ...(typeof call.id === 'string' && call.id ? { id: call.id } : {}),
          response: known ? { result: executeTool(context, call.name, call.args) } : { error: 'Función de consulta no disponible.' }
        } };
      });
      if (!executed) throw geminiError('UNKNOWN_FUNCTION', { diagnostic });
      // Retain the complete original model content and signatures, preserving order.
      contents.push(modelContent, { role: 'user', parts: responses });
      continue;
    }
    const reply = parts.filter(part => !part.thought && typeof part.text === 'string')
      .map(part => part.text).join('').trim();
    if (executed && reply && diagnostic.finishReason === 'STOP') return reply.slice(0, MAX_REPLY_CHARS);
    throw geminiError(executed ? 'EMPTY_FINAL_RESPONSE' : 'NO_FUNCTION_CALL', { diagnostic });
  }
  throw geminiError('TOOL_ROUND_LIMIT');
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    ...headers
  });
  response.end(JSON.stringify(body));
}

function sendHtml(response, status, html, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    ...headers
  });
  response.end(html);
}

const LOGIN_PAGE = `<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Acceso | OT Consulting</title>
  <style>
    :root{font-family:Inter,Segoe UI,Arial,sans-serif;color:#292524;background:#f8f7f5}
    *{box-sizing:border-box}
    body{min-height:100vh;display:grid;place-items:center;margin:0;padding:24px}
    main{width:min(100%,400px);padding:36px;background:#fff;border:1px solid #e7e5e4;border-radius:16px;box-shadow:0 16px 48px #29252412}
    .mark{display:grid;place-items:center;width:48px;height:48px;margin-bottom:24px;border-radius:12px;background:#b91c1c;color:white;font-weight:800}
    h1{margin:0 0 8px;font-size:1.55rem}
    p{margin:0 0 24px;color:#78716c;line-height:1.5}
    label{display:block;margin-bottom:8px;font-size:.9rem;font-weight:650}
    input{width:100%;padding:12px;border:1px solid #d6d3d1;border-radius:8px;font:inherit}
    input:focus{outline:2px solid #b91c1c;outline-offset:2px}
    button{width:100%;margin-top:16px;padding:12px;border:0;border-radius:8px;background:#b91c1c;color:white;font:inherit;font-weight:700;cursor:pointer}
    #error{min-height:1.4em;margin:12px 0 0;color:#b91c1c;font-size:.9rem}
    .note{margin:16px 0 0;font-size:.8rem}
  </style>
</head>
<body>
  <main>
    <div class="mark" aria-hidden="true">OT</div>
    <h1>OT Consulting</h1>
    <p>Ingresa la contraseña de demostración para continuar.</p>
    <form id="login-form">
      <label for="password">Contraseña</label>
      <input id="password" name="password" type="password" autocomplete="current-password" maxlength="512" required autofocus>
      <button type="submit">Entrar</button>
      <p id="error" role="alert" aria-live="polite"></p>
    </form>
    <p class="note">Entorno de demostración · datos ficticios</p>
  </main>
  <script>
    document.getElementById('login-form').addEventListener('submit', async event => {
      event.preventDefault();
      const password = document.getElementById('password');
      const error = document.getElementById('error');
      error.textContent = '';
      try {
        const response = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: password.value })
        });
        if (response.ok) {
          location.replace('/');
          return;
        }
        error.textContent = 'Contraseña incorrecta o acceso temporalmente no disponible.';
        password.value = '';
        password.focus();
      } catch {
        error.textContent = 'No fue posible conectar con el servidor. Intenta de nuevo.';
      }
    });
  </script>
</body>
</html>`;

function passwordMatches(candidate, expected) {
  const candidateHash = crypto.createHash('sha256').update(candidate).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(candidateHash, expectedHash);
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  if (origin === 'null') return false;
  try {
    const parsed = new URL(origin);
    return ['http:', 'https:'].includes(parsed.protocol) && parsed.host === request.headers.host;
  } catch {
    return false;
  }
}

function createServer(options = {}) {
  const apiKey = Object.prototype.hasOwnProperty.call(options, 'apiKey') ? String(options.apiKey || '') : loadApiKey();
  const demoPassword = Object.prototype.hasOwnProperty.call(options, 'demoPassword')
    ? String(options.demoPassword || '')
    : loadDemoPassword();
  if (Buffer.byteLength(demoPassword, 'utf8') < 16) {
    throw new Error('DEMO_PASSWORD must contain at least 16 bytes.');
  }
  const chatRateLimit = Number.isInteger(options.geminiRequestsPerMinute)
    ? options.geminiRequestsPerMinute
    : CHAT_RATE_LIMIT;
  if (chatRateLimit < 1) throw new Error('Gemini rate limit must be at least one request per minute.');
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const reportGeminiError = options.onGeminiError || ((code, diagnostic) => console.error('Gemini request failure:', code, JSON.stringify(diagnostic || {})));
  const sessions = new Map();
  let chatWindowStartedAt = 0;
  let chatRequestCount = 0;

  function sessionInfo(request) {
    const cookie = String(request.headers.cookie || '').split(';')
      .map(part => part.trim())
      .find(part => part.startsWith(`${SESSION_COOKIE}=`));
    const token = cookie?.slice(SESSION_COOKIE.length + 1) || '';
    if (!/^[a-f0-9]{64}$/.test(token)) return false;
    const expiresAt = sessions.get(token);
    if (!expiresAt || expiresAt <= Date.now()) {
      sessions.delete(token);
      return false;
    }
    return { token, expires: expiresAt };
  }
  const hasValidSession = request => Boolean(sessionInfo(request));
  const workspace = createWorkspace({ getEnv: options.googleEnv || loadEnvironmentValue, fetchImpl: options.googleFetch || globalThis.fetch, readJson, sendJson, sessionInfo, sameOrigin });

  function consumeChatRequest() {
    const now = Date.now();
    if (now - chatWindowStartedAt >= CHAT_RATE_WINDOW_MS) {
      chatWindowStartedAt = now;
      chatRequestCount = 0;
    }
    if (chatRequestCount >= chatRateLimit) {
      return Math.max(1, Math.ceil((CHAT_RATE_WINDOW_MS - (now - chatWindowStartedAt)) / 1000));
    }
    chatRequestCount += 1;
    return 0;
  }

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/health') {
      return sendJson(response, 200, { status: 'ok' });
    }
    if (request.method === 'GET' && url.pathname === '/api/health') {
      return sendJson(response, 200, { configured: Boolean(apiKey), model: MODEL });
    }
    if (request.method === 'POST' && url.pathname === '/api/login') {
      if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Origen no permitido.' });
      if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
        return sendJson(response, 415, { error: 'Se requiere una solicitud JSON.' });
      }
      let body;
      try {
        body = await readJson(request);
      } catch (error) {
        const status = error.statusCode || 400;
        return sendJson(response, status, {
          error: status === 413 ? 'La solicitud excede el tamaño permitido.' : 'La solicitud no contiene JSON válido.'
        });
      }
      const candidate = typeof body?.password === 'string' ? body.password : '';
      if (Buffer.byteLength(candidate, 'utf8') > MAX_PASSWORD_BYTES || !passwordMatches(candidate, demoPassword)) {
        return sendJson(response, 401, { error: 'Credenciales incorrectas.' });
      }
      const now = Date.now();
      for (const [token, expiresAt] of sessions) {
        if (expiresAt <= now) sessions.delete(token);
      }
      if (sessions.size >= 500) sessions.delete(sessions.keys().next().value);
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, now + SESSION_TTL_MS);
      const forwardedProtocol = String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const secure = Boolean(request.socket.encrypted) || forwardedProtocol === 'https';
      const cookie = `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure ? '; Secure' : ''}`;
      return sendJson(response, 200, { authenticated: true }, { 'Set-Cookie': cookie });
    }
    if (url.pathname === '/api/logout') {
      if (request.method !== 'POST') return sendJson(response, 405, { error: 'Método no permitido.' }, { Allow: 'POST' });
      if (!sameOrigin(request) || !request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
        return sendJson(response, 403, { error: 'Solicitud no permitida.' });
      }
      const session = sessionInfo(request);
      if (session) {
        sessions.delete(session.token);
        workspace.clearSession(session.token);
      }
      const forwardedProtocol = String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const secure = Boolean(request.socket.encrypted) || forwardedProtocol === 'https';
      const cookie = `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure ? '; Secure' : ''}`;
      return sendJson(response, 200, { authenticated: false }, { 'Set-Cookie': cookie });
    }
    if (url.pathname.startsWith('/api/google/')) {
      await workspace.handle(request, response, url);
      return;
    }
    if (!hasValidSession(request)) {
      if (request.method === 'GET' || request.method === 'HEAD') {
        return sendHtml(response, 200, request.method === 'HEAD' ? '' : LOGIN_PAGE);
      }
      return sendJson(response, 401, { error: 'Inicia sesión para continuar.' });
    }
    if (request.method === 'POST' && url.pathname === '/api/agent/propose') {
      if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Origen no permitido.' });
      if (!apiKey) return sendJson(response, 503, { error: 'Gemini no está configurado.' });
      if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) return sendJson(response, 415, { error: 'Se requiere JSON.' });
      try {
        const body = await readJson(request);
        const retryAfter = consumeChatRequest();
        if (retryAfter) return sendJson(response, 429, { error: 'Límite de consultas alcanzado. Intenta más tarde.' }, { 'Retry-After': String(retryAfter) });
        const plan = await propose({ generate: geminiGenerate, fetchImpl, apiKey, body });
        return sendJson(response, 200, { plan });
      } catch (error) {
        if (error.safeCode) reportGeminiError(error.safeCode, error.diagnostic);
        const status = error.statusCode || (error.upstreamStatus === 429 ? 429 : 502);
        return sendJson(response, status, { error: error.statusCode ? error.message : status === 429 ? 'Gemini alcanzó su cuota. Intenta más tarde.' : 'No se pudo preparar la acción con Gemini. Revisa los logs del servidor.' });
      }
    }
    if (request.method === 'POST' && url.pathname === '/api/chat') {
      if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Origen no permitido.' });
      if (!apiKey) return sendJson(response, 503, { error: 'La API de Gemini no está configurada en el servidor local.' });
      if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
        return sendJson(response, 415, { error: 'Se requiere una solicitud JSON.' });
      }
      try {
        const body = await readJson(request);
        const messages = normalizeMessages(body?.messages);
        const context = normalizeContext(body?.context);
        if (!messages || !context || !context.period || !context.cutoff) {
          return sendJson(response, 400, { error: 'La conversación o el contexto actual no son válidos.' });
        }
        const retryAfter = consumeChatRequest();
        if (retryAfter) {
          return sendJson(response, 429, { error: 'Se alcanzó el límite de consultas de Gemini. Intenta de nuevo en un minuto.' }, {
            'Retry-After': String(retryAfter)
          });
        }
        const reply = await answerWithGemini(fetchImpl, apiKey, messages, context);
        return sendJson(response, 200, { reply });
      } catch (error) {
        if (error.safeCode) reportGeminiError(error.safeCode, error.diagnostic);
        const status = error.statusCode || (error.upstreamStatus === 429 ? 429 : 502);
        const reason = error.diagnostic?.reason;
        const message = status === 413
          ? 'La solicitud excede el tamaño permitido.'
          : status === 400
            ? 'La solicitud no contiene JSON válido.'
            : status === 429
              ? 'Gemini alcanzó un límite de consultas. Intenta más tarde.'
              : reason === 'REGION_RESTRICTION'
                ? 'Google no permite Gemini desde la ubicación del servidor. Contacta al administrador.'
                : reason === 'BILLING_OR_TIER' || reason === 'API_KEY' || error.upstreamStatus === 403 || error.upstreamStatus === 401
                  ? 'Gemini no está disponible con la configuración actual del servidor. Contacta al administrador.'
                  : error.upstreamStatus === 400
                    ? 'Gemini rechazó la solicitud. Contacta al administrador para revisar los registros.'
                    : error.safeCode?.endsWith('_BLOCKED')
                      ? 'Gemini no pudo responder a esta consulta. Intenta reformularla.'
                      : 'No se pudo obtener una respuesta de Gemini. Revisa la conexión y vuelve a intentar.';
        return sendJson(response, status, { error: message });
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return sendJson(response, 405, { error: 'Método no permitido.' });
    }
    let file;
    try {
      file = decodeURIComponent(url.pathname === '/' ? 'index.html' : url.pathname === '/workspace' ? 'workspace.html' : url.pathname.slice(1));
    } catch {
      return sendJson(response, 400, { error: 'Ruta no válida.' });
    }
    if (!STATIC_FILES.has(file)) return sendJson(response, 404, { error: 'Recurso no encontrado.' });
    try {
      let content = await fs.promises.readFile(path.join(ROOT, file));
      if (file === 'index.html' || file === 'OT_Consulting_Prototipo.html') {
        const html = content.toString('utf8');
        const additions = (html.includes('workspace-nav.js') ? '' : '<script src="/workspace-nav.js" defer></script>') + (html.includes('agent-actions.js') ? '' : '<link rel="stylesheet" href="/agent-actions.css"><script src="/agent-actions.js" defer></script>');
        if (additions) content = Buffer.from(html.replace(/<\/body>/i, additions + '</body>'));
      }
      if (file === 'workspace.html') {
        const html = content.toString('utf8');
        if (!html.includes('workspace-nav.js')) content = Buffer.from(html.replace(/<\/body>/i, '<script src="/workspace-nav.js" defer></script></body>'));
      }
      response.writeHead(200, {
        'Content-Type': CONTENT_TYPES[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY'
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch {
      sendJson(response, 404, { error: 'Recurso no encontrado.' });
    }
  });
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT debe ser un puerto válido entre 1 y 65535.');
    process.exitCode = 1;
  } else {
    try {
      const server = createServer();
      server.listen(port, '0.0.0.0', () => {
        console.log(`OT Consulting escuchando en 0.0.0.0:${port}`);
        console.log(`Gemini: ${loadApiKey() ? 'configurado' : 'falta GEMINI_API_KEY'}`);
      });
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}

module.exports = {
  createServer,
  executeTool,
  loadApiKey,
  loadDemoPassword,
  normalizeContext,
  normalizeMessages,
  SYSTEM_INSTRUCTION,
  TOOL_DECLARATIONS
};
