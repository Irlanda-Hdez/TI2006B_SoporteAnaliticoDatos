'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createServer,
  executeTool,
  normalizeContext
} = require('./server.cjs');

const DEMO_PASSWORD = 'test-demo-password-only';

async function withServer(options, run) {
  const server = createServer(options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

async function signIn(base, password = DEMO_PASSWORD) {
  const response = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ password })
  });
  return {
    response,
    cookie: response.headers.get('set-cookie')?.split(';')[0] || ''
  };
}

function contextFixture() {
  return {
    period: '2026-11',
    cutoff: '2026-11-29',
    summary: {
      availability: { available: 2, eligible: 4 },
      utilization: { plannedHours: 120, capacityHours: 400, freeHours: 280, percent: 0.3 },
      payroll: { plannedTotal: 500000, allocated: 200000, unallocated: 300000 }
    },
    consultants: [
      { alias: 'Consultor 01', role: 'Consultor funcional', available: true, availabilityStatus: 'Disponible', freeHours: 120, skills: [{ name: 'Oracle', level: 3, status: 'Vigente' }] },
      { alias: 'Consultor 02', role: 'Analista', available: false, availabilityStatus: 'Asignado', freeHours: 0, skills: [{ name: 'Oracle', level: 4, status: 'Vigente' }] }
    ],
    staffing: [{ project: 'Proyecto 01', role: 'Consultor funcional', required: 2, assigned: 1, estimated: 2, status: 'Parcialmente cubierta', candidateCount: 1, candidates: ['Consultor 01'], skills: [{ name: 'Oracle', level: 3 }] }],
    skillCoverage: [{ project: 'Proyecto 01', skill: 'Oracle', minimumLevel: 3, covered: 1, total: 2, status: 'Parcialmente cubierto' }],
    profitability: [{ project: 'Proyecto 01', revenuePlan: 100000, costPlan: 80000, profitPlan: 20000, marginPlan: 0.2, targetMargin: 0.25, marginDeviationPP: -5, actualApprovedLaborCost: 20000, forecastRevenue: 100000, forecastCost: 85000, forecastProfit: 15000, forecastMargin: 0.15, forecastMode: 'Plan' }],
    releases: [{ consultant: 'Consultor 01', date: '2026-12-10', days: 11 }],
    alerts: [{ severity: 'Alta', area: 'Operaciones', title: 'Brecha en Proyecto 01' }],
    employeeNames: ['No debe transmitirse'],
    salaries: [999999]
  };
}

test('normaliza el contexto sin conservar propiedades personales o desconocidas', () => {
  const safe = normalizeContext(contextFixture());
  assert.equal(safe.consultants[0].alias, 'Consultor 01');
  assert.equal(safe.salaries, undefined);
  assert.equal(safe.employeeNames, undefined);
  assert.equal(safe.consultants[0].salary, undefined);
  assert.equal(safe.staffing[0].skills[0].status, undefined);
  assert.equal(safe.summary.payroll.unallocated, 300000);
});

test('ejecuta funciones de negocio sobre los agregados recibidos', () => {
  const context = normalizeContext(contextFixture());
  assert.deepEqual(executeTool(context, 'list_available_consultants', { skill: 'Oracle', minimum_level: 3 }).consultants.map(item => item.alias), ['Consultor 01']);
  assert.equal(executeTool(context, 'get_upcoming_releases', { days: 10 }).releases.length, 0);
  assert.equal(executeTool(context, 'get_upcoming_releases', { days: 30 }).releases.length, 1);
  assert.equal(executeTool(context, 'get_project_profitability', { project: 'Proyecto 01' }).figures[0].marginDeviationPP, -5);
});

test('sirve la aplicación, protege archivos privados y completa function calling sin filtrar la clave', async () => {
  const apiKey = 'test-secret-key';
  const outboundRequests = [];
  const fetchImpl = async (_url, options) => {
    outboundRequests.push({ headers: options.headers, body: JSON.parse(options.body) });
    if (outboundRequests.length === 1) {
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_operational_summary', args: {} } }] } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const toolPart = outboundRequests[1].body.contents.at(-1).parts[0].functionResponse;
    assert.equal(toolPart.response.result.payroll.unallocated, 300000);
    return new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: 'Hay 2 consultores disponibles en noviembre.' }] } }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  await withServer({ apiKey, demoPassword: DEMO_PASSWORD, fetchImpl }, async base => {
    const health = await fetch(`${base}/health`);
    assert.deepEqual(await health.json(), { status: 'ok' });
    const unauthenticatedPage = await fetch(base);
    assert.match(await unauthenticatedPage.text(), /Ingresa la contraseña de demostración/);
    const { response: login, cookie } = await signIn(base);
    assert.equal(login.status, 200);
    assert.match(cookie, /^otc_demo_session=/);
    assert.match(login.headers.get('set-cookie'), /HttpOnly/);
    assert.match(login.headers.get('set-cookie'), /SameSite=Lax/);
    const page = await fetch(base, { headers: { Cookie: cookie } });
    assert.equal(page.status, 200);
    assert.match(await page.text(), /OT Consulting/);
    const privateFile = await fetch(`${base}/.env`, { headers: { Cookie: cookie } });
    assert.equal(privateFile.status, 404);
    const packageFile = await fetch(`${base}/package.json`, { headers: { Cookie: cookie } });
    assert.equal(packageFile.status, 404);
    const exampleFile = await fetch(`${base}/.env.example`, { headers: { Cookie: cookie } });
    assert.equal(exampleFile.status, 404);
    const response = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base, Cookie: cookie },
      body: JSON.stringify({ messages: [{ role: 'user', text: '¿Cuántos consultores disponibles hay?' }], context: contextFixture() })
    });
    assert.equal(response.status, 200);
    const reply = await response.text();
    assert.match(reply, /2 consultores disponibles/);
    assert.equal(reply.includes(apiKey), false);
    assert.equal(outboundRequests.length, 2);
    assert.equal(outboundRequests[0].headers['x-goog-api-key'], apiKey);
    assert.equal(outboundRequests[0].body.tool_config.function_calling_config.mode, 'ANY');
    assert.ok(outboundRequests[0].body.tools[0].function_declarations.some(tool => tool.name === 'get_operational_summary'));
    assert.equal(JSON.stringify(outboundRequests[0].body).includes('No debe transmitirse'), false);
    assert.equal(JSON.stringify(outboundRequests[0].body).includes('999999'), false);
    assert.equal(JSON.stringify(outboundRequests[1].body).includes(apiKey), false);
    assert.equal(outboundRequests[1].body.tool_config.function_calling_config.mode, 'NONE');
  });
});

test('rechaza orígenes ajenos y muestra un error seguro si falta configuración', async () => {
  await withServer({ apiKey: '', demoPassword: DEMO_PASSWORD, fetchImpl: async () => { throw new Error('No debe llamarse'); } }, async base => {
    const health = await fetch(`${base}/api/health`);
    assert.deepEqual(await health.json(), { configured: false, model: 'gemini-3.5-flash-lite' });
    const { cookie } = await signIn(base);
    const body = JSON.stringify({ messages: [{ role: 'user', text: 'Pregunta' }], context: contextFixture() });
    const missingKey = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base, Cookie: cookie },
      body
    });
    assert.equal(missingKey.status, 503);
    assert.doesNotMatch(await missingKey.text(), /GEMINI_API_KEY|secret/i);
  });
  await withServer({ apiKey: 'test-key', demoPassword: DEMO_PASSWORD, fetchImpl: async () => { throw new Error('No debe llamarse'); } }, async base => {
    const { cookie } = await signIn(base);
    const response = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://example.test', Cookie: cookie },
      body: JSON.stringify({ messages: [{ role: 'user', text: 'Pregunta' }], context: contextFixture() })
    });
    assert.equal(response.status, 403);
  });
});

test('no reenvía mensajes de error del proveedor ni la clave al navegador', async () => {
  const apiKey = 'another-test-secret';
  await withServer({
    apiKey,
    demoPassword: DEMO_PASSWORD,
    onGeminiError: () => {},
    fetchImpl: async () => new Response(JSON.stringify({
      error: { message: `Invalid key ${apiKey}` }
    }), { status: 400, headers: { 'Content-Type': 'application/json' } })
  }, async base => {
    const { cookie } = await signIn(base);
    const response = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base, Cookie: cookie },
      body: JSON.stringify({ messages: [{ role: 'user', text: '¿Qué proyectos necesitan atención?' }], context: contextFixture() })
    });
    const text = await response.text();
    assert.equal(response.status, 502);
    assert.match(text, /No se pudo obtener una respuesta de Gemini/);
    assert.equal(text.includes(apiKey), false);
    assert.equal(text.includes('Invalid key'), false);
  });
});

test('requiere contraseña, limita intentos de Gemini y protege el inicio de sesión', async () => {
  assert.throws(() => createServer({ apiKey: 'test-key', demoPassword: 'short' }), /DEMO_PASSWORD/);
  let outboundRequests = 0;
  await withServer({
    apiKey: 'test-key',
    demoPassword: DEMO_PASSWORD,
    geminiRequestsPerMinute: 1,
    fetchImpl: async () => {
      outboundRequests += 1;
      if (outboundRequests === 1) {
        return new Response(JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_operational_summary', args: {} } }] } }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Consulta de prueba.' }] } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
  }, async base => {
    const invalidLogin = await signIn(base, 'incorrect-password');
    assert.equal(invalidLogin.response.status, 401);
    assert.equal(invalidLogin.cookie, '');
    const { cookie } = await signIn(base);
    const body = JSON.stringify({
      messages: [{ role: 'user', text: '¿Cuántos consultores disponibles hay?' }],
      context: contextFixture()
    });
    const headers = { 'Content-Type': 'application/json', Origin: base, Cookie: cookie };
    const first = await fetch(`${base}/api/chat`, { method: 'POST', headers, body });
    assert.equal(first.status, 200);
    const limited = await fetch(`${base}/api/chat`, { method: 'POST', headers, body });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal(outboundRequests, 2);
  });
});
