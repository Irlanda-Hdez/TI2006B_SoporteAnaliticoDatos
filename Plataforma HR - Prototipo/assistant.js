'use strict';

const ASSISTANT_HISTORY_KEY = 'otc_copilot_history_v1';
const ASSISTANT_RETRY_KEY = 'otc_copilot_retry_after_v1';
const ASSISTANT_SUGGESTIONS = [
  '¿Cuál es el margen de cada proyecto?',
  '¿Cuántos consultores están disponibles?',
  '¿Quiénes tienen conocimientos de Oracle?'
];
let assistantHistory = loadAssistantHistory();
let assistantBusy = false;
let assistantConnection = 'unknown';
let assistantError = '';
let assistantRetryQuestion = assistantHistory.at(-1)?.role === 'user' ? assistantHistory.at(-1).text : '';
let assistantRetryPending = Boolean(assistantRetryQuestion);
let assistantRetryAt = loadAssistantRetryAt();
let assistantRetryTimer = null;
let assistantCopiedIndex = -1;
if (assistantRetryPending && !assistantError) assistantError = 'La solicitud anterior no recibió respuesta.';

function loadAssistantRetryAt() {
  try {
    const saved = Number(localStorage.getItem(ASSISTANT_RETRY_KEY));
    return Number.isFinite(saved) ? saved : 0;
  } catch {
    return 0;
  }
}

function loadAssistantHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(ASSISTANT_HISTORY_KEY) || '[]');
    return Array.isArray(saved)
      ? saved.filter(message => message && ['user', 'model'].includes(message.role) && typeof message.text === 'string').slice(-24)
      : [];
  } catch {
    return [];
  }
}

function saveAssistantHistory() {
  try {
    localStorage.setItem(ASSISTANT_HISTORY_KEY, JSON.stringify(assistantHistory.slice(-24)));
  } catch {
    assistantError = 'No se pudo guardar el historial en este navegador.';
  }
}

function assistantAliases() {
  const employees = [...state.employees].sort((a, b) => a.id.localeCompare(b.id));
  const projects = [...state.projects].sort((a, b) => a.id.localeCompare(b.id));
  const clients = [...state.clients].sort((a, b) => a.id.localeCompare(b.id));
  return {
    employees: new Map(employees.map((employee, index) => [employee.id, `Consultor ${String(index + 1).padStart(2, '0')}`])),
    projects: new Map(projects.map((project, index) => [project.id, `Proyecto ${String(index + 1).padStart(2, '0')}`])),
    clients: new Map(clients.map((client, index) => [client.id, `Cliente ${String(index + 1).padStart(2, '0')}`]))
  };
}

function assistantContext() {
  const aliases = assistantAliases();
  const current = metrics(state, selectedMonth);
  const cutoff = state.settings.asof;
  const activeProjects = state.projects.filter(project =>
    project.status !== 'Cancelado' && project.status !== 'Finalizado'
  );
  const requiredSkills = [...new Set(state.requirements
    .filter(requirement => requirement.end >= cutoff && activeProjects.some(project => project.id === requirement.project))
    .flatMap(requirement => (requirement.skills || []).map(skill => skill.id)))];
  const availablePeople = new Map(current.people.map(person => [person.e.id, person]));
  const consultants = state.employees
    .filter(employee => employee.eligible && active(employee, cutoff))
    .map(employee => {
      const person = availablePeople.get(employee.id);
      const availabilityStatus = person ? statusOf(person) : 'Sin capacidad en el periodo';
      const available = Boolean(person && ['Disponible', 'Parcial'].includes(availabilityStatus)
        && (by(state.roles, employee.role)?.multi || person.planned <= .01));
      const skills = requiredSkills.map(id => {
        const definition = by(state.skills, id);
        const assessment = currentAssessment(state, employee.id, id, cutoff);
        const validUntil = assessment ? expires(assessment.date, state.settings.reviewMonths) : '';
        const valid = Boolean(assessment && validUntil >= cutoff);
        return {
          name: definition?.name || id,
          level: valid ? assessment.level : null,
          status: valid ? 'Vigente' : assessment ? 'Vencida' : 'Sin evaluación',
          validUntil
        };
      });
      return {
        alias: aliases.employees.get(employee.id),
        role: lookup('roles', employee.role),
        available,
        availabilityStatus,
        freeHours: person ? Math.round(person.free * 100) / 100 : 0,
        skills
      };
    });
  const staffing = [];
  for (const requirement of state.requirements.filter(item =>
    item.end >= cutoff && activeProjects.some(project => project.id === item.project)
  )) {
    const project = by(state.projects, requirement.project);
    if (!project) continue;
    const need = { ...requirement, start: maxDate(requirement.start, cutoff) };
    const matches = state.employees
      .filter(employee => employee.eligible)
      .map(employee => match(state, employee, need, { skills: requirement.skills || [] }));
    const assigned = state.assignments
      .filter(assignment => assignment.status === 'Confirmada'
        && assignment.project === requirement.project
        && (assignment.requirement === requirement.id || (!assignment.requirement && assignment.role === requirement.role)))
      .map(assignment => assignment.employee);
    const candidates = matches
      .filter(candidate => candidate.ok && !assigned.includes(candidate.e.id))
      .map(candidate => aliases.employees.get(candidate.e.id))
      .filter(Boolean);
    const estimate = current.cover.detail.find(item => item.q.id === requirement.id);
    staffing.push({
      project: aliases.projects.get(project.id),
      role: lookup('roles', requirement.role),
      required: requirement.count,
      assigned: estimate?.assigned ?? 0,
      estimated: estimate?.n ?? 0,
      status: estimate?.staffingStatus || 'Sin cobertura',
      candidateCount: candidates.length,
      candidates,
      skills: (requirement.skills || []).map(skill => ({
        name: lookup('skills', skill.id),
        level: skill.level
      }))
    });
  }
  const skillCoverage = activeProjects.flatMap(project =>
    projectSkillCoverage(state, project.id).map(item => ({
      project: aliases.projects.get(project.id),
      skill: lookup('skills', item.id),
      minimumLevel: item.level,
      covered: item.covered,
      total: item.total,
      status: item.status
    }))
  );
  const profitability = current.fs.map(finance => ({
    project: aliases.projects.get(finance.p.id),
    revenuePlan: finance.revenue,
    costPlan: finance.cost,
    profitPlan: finance.profit,
    marginPlan: finance.margin,
    targetMargin: finance.p.target,
    marginDeviationPP: finance.dev === null ? null : Math.round(finance.dev * 10000) / 100,
    actualApprovedLaborCost: finance.actualCost,
    forecastRevenue: finance.forecastRevenue,
    forecastCost: finance.forecastCost,
    forecastProfit: finance.forecastProfit,
    forecastMargin: finance.forecastMargin,
    forecastMode: finance.forecastMode
  }));
  const eligibleCount = current.people.filter(person => active(person.e, cutoff)).length;
  const availableCount = consultants.filter(consultant => consultant.available).length;
  const payrollTotal = current.pay;
  const payrollAllocated = current.alloc;
  const payrollUnallocated = current.unalloc;
  const scrubbedAlerts = alertList(state, selectedMonth, current).map(alert => {
    let title = alert.title;
    for (const employee of state.employees) {
      title = title.split(employee.name).join(aliases.employees.get(employee.id));
      title = title.split(employee.id).join(aliases.employees.get(employee.id));
    }
    for (const project of state.projects) {
      title = title.split(project.name).join(aliases.projects.get(project.id));
      title = title.split(project.id).join(aliases.projects.get(project.id));
    }
    return { severity: alert.severity, area: alert.sub.split(' · ').pop(), title };
  });
  const releases = current.releases.map(release => ({
    consultant: aliases.employees.get(release.e.id),
    date: release.date,
    days: days(cutoff, release.date)
  }));
  return {
    period: selectedMonth,
    cutoff,
    summary: {
      availability: { available: availableCount, eligible: eligibleCount },
      utilization: {
        plannedHours: Math.round(current.planned * 100) / 100,
        capacityHours: Math.round(current.cap * 100) / 100,
        freeHours: Math.round(current.free * 100) / 100,
        percent: current.util
      },
      payroll: {
        plannedTotal: payrollTotal,
        allocated: payrollAllocated,
        unallocated: payrollUnallocated
      }
    },
    consultants,
    staffing,
    skillCoverage,
    profitability,
    releases,
    alerts: scrubbedAlerts
  };
}

function sanitizeAssistantMessage(value) {
  const aliases = assistantAliases();
  const replacements = [];
  for (const employee of state.employees) {
    replacements.push([employee.name, aliases.employees.get(employee.id)], [employee.id, aliases.employees.get(employee.id)]);
  }
  for (const project of state.projects) {
    replacements.push([project.name, aliases.projects.get(project.id)], [project.id, aliases.projects.get(project.id)]);
  }
  for (const client of state.clients) {
    replacements.push([client.name, aliases.clients.get(client.id)], [client.id, aliases.clients.get(client.id)]);
  }
  let output = value;
  for (const [source, alias] of replacements.sort((a, b) => b[0].length - a[0].length)) {
    if (source) output = output.replace(new RegExp(source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), alias);
  }
  return output;
}

function assistantEscapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function assistantRenderInline(value) {
  const codeSegments = [];
  let output = String(value ?? '').replace(/`([^`\n]+)`/g, (match, code) => {
    const token = `\u0000CODE${codeSegments.length}\u0000`;
    codeSegments.push(`<code>${assistantEscapeHtml(code)}</code>`);
    return token;
  });
  output = assistantEscapeHtml(output)
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, (match, a, b) => `<strong>${a || b}</strong>`)
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>')
    .replace(/(?<!_)_([^_\n]+)_(?!_)/g, '<em>$1</em>');
  for (let index = 0; index < codeSegments.length; index += 1) {
    output = output.split(`\u0000CODE${index}\u0000`).join(codeSegments[index]);
  }
  return output;
}

function assistantTableCells(line) {
  let source = line.trim();
  if (source.startsWith('|')) source = source.slice(1);
  if (source.endsWith('|') && !source.endsWith('\\|')) source = source.slice(0, -1);
  const cells = [];
  let cell = '';
  let inCode = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '\\' && source[index + 1] === '|') {
      cell += '|';
      index += 1;
    } else if (character === '`') {
      inCode = !inCode;
      cell += character;
    } else if (character === '|' && !inCode) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += character;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function assistantTableAlignments(line) {
  const cells = assistantTableCells(line);
  if (!cells.length || cells.some(cell => !/^:?-{3,}:?$/.test(cell))) return null;
  return cells.map(cell => cell.startsWith(':') && cell.endsWith(':')
    ? 'center'
    : cell.endsWith(':') ? 'right' : 'left');
}

function assistantHasTableHeader(lines, index) {
  return Boolean(lines[index]?.includes('|')
    && lines[index + 1]?.includes('|')
    && assistantTableAlignments(lines[index + 1]));
}

function assistantRenderTable(lines, start) {
  const headers = assistantTableCells(lines[start]);
  const alignments = assistantTableAlignments(lines[start + 1]) || [];
  const renderCell = (tag, value, index) =>
    `<${tag} class="assistant-align-${alignments[index] || 'left'}">${assistantRenderInline(value)}</${tag}>`;
  const rows = [];
  let index = start + 2;
  while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
    const cells = assistantTableCells(lines[index]);
    rows.push(`<tr>${headers.map((header, cellIndex) => renderCell('td', cells[cellIndex] || '', cellIndex)).join('')}</tr>`);
    index += 1;
  }
  return {
    html: `<div class="assistant-table-wrap"><table class="assistant-table"><thead><tr>${headers.map((header, cellIndex) => renderCell('th', header, cellIndex)).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`,
    next: index
  };
}

function assistantIsFence(line) {
  return /^\s{0,3}```/.test(line);
}

function assistantIsHorizontalRule(line) {
  return /^\s{0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(line);
}

function assistantListMatch(line) {
  return line.match(/^\s{0,3}([-+*]|\d+[.)])\s+(.+)$/);
}

function assistantIsBlockStart(lines, index) {
  const line = lines[index];
  return /^\s{0,3}#{1,6}\s+/.test(line)
    || assistantIsFence(line)
    || assistantIsHorizontalRule(line)
    || assistantListMatch(line)
    || assistantHasTableHeader(lines, index);
}

function assistantRenderMarkdown(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (assistantIsFence(line)) {
      const code = [];
      index += 1;
      while (index < lines.length && !assistantIsFence(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(`<pre class="assistant-code-block"><code>${assistantEscapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }
    if (assistantHasTableHeader(lines, index)) {
      const table = assistantRenderTable(lines, index);
      blocks.push(table.html);
      index = table.next;
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const tag = `h${Math.min(5, heading[1].length + 2)}`;
      blocks.push(`<${tag}>${assistantRenderInline(heading[2])}</${tag}>`);
      index += 1;
      continue;
    }
    if (assistantIsHorizontalRule(line)) {
      blocks.push('<hr class="assistant-markdown-rule">');
      index += 1;
      continue;
    }
    const list = assistantListMatch(line);
    if (list) {
      const ordered = /^\d/.test(list[1]);
      const tag = ordered ? 'ol' : 'ul';
      const items = [];
      while (index < lines.length) {
        const item = assistantListMatch(lines[index]);
        if (!item || /^\d/.test(item[1]) !== ordered) break;
        items.push(`<li>${assistantRenderInline(item[2])}</li>`);
        index += 1;
      }
      blocks.push(`<${tag}>${items.join('')}</${tag}>`);
      continue;
    }
    const paragraph = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !assistantIsBlockStart(lines, index)) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(`<p>${paragraph.map(assistantRenderInline).join('<br>')}</p>`);
  }
  return blocks.join('');
}

function assistantRetrySeconds() {
  return Math.max(0, Math.ceil((assistantRetryAt - Date.now()) / 1000));
}

function assistantScheduleRetryRefresh() {
  const seconds = assistantRetrySeconds();
  if (!assistantRetryPending || !seconds || assistantRetryTimer) return;
  assistantRetryTimer = setTimeout(() => {
    assistantRetryTimer = null;
    if (page === 'assistant') render();
  }, seconds * 1000 + 25);
}

function assistantScrollToLatest() {
  const history = $('assistant-history');
  if (history) history.scrollTop = history.scrollHeight;
}

function assistantReferenceDetails(aliases) {
  const projects = [...aliases.projects].map(([id, alias]) => `${alias} = ${esc(lookup('projects', id))}`);
  const consultants = [...aliases.employees].map(([id, alias]) => `${alias} = ${esc(lookup('employees', id))}`);
  return `<details class="assistant-references"><summary>Referencias de alias (solo visibles aquí)</summary><div class="assistant-reference-list"><strong>Proyectos</strong>${projects.map(item => `<span>${item}</span>`).join('')}<strong>Consultores</strong>${consultants.map(item => `<span>${item}</span>`).join('')}</div></details>`;
}

function assistantPage() {
  const aliases = assistantAliases();
  const messages = assistantHistory.map((message, index) => {
    const isUser = message.role === 'user';
    const copyButton = isUser ? '' : `<button type="button" class="assistant-copy" aria-label="Copiar respuesta ${index + 1}" onclick="copyAssistantResponse(${index})">${assistantCopiedIndex === index ? 'Copiado' : 'Copiar'}</button>`;
    const content = isUser
      ? `<div class="assistant-message-content">${assistantEscapeHtml(message.text)}</div>`
      : `<div class="assistant-message-content assistant-markdown">${assistantRenderMarkdown(message.text)}</div>`;
    return `<article class="assistant-message ${isUser ? 'user' : 'copilot'}"><div class="assistant-message-head"><strong>${isUser ? 'Tú' : 'OT Copilot'}</strong>${copyButton}</div>${content}</article>`;
  }).join('');
  const welcome = assistantHistory.length ? '' : `<div class="assistant-welcome"><h2>¿Cómo podemos mejorar tu operación hoy?</h2><p>Consulta talento, asignaciones y rentabilidad con datos actuales de la aplicación.</p></div>`;
  const suggestions = assistantHistory.length ? '' : `<div class="assistant-suggestions">${ASSISTANT_SUGGESTIONS.map((question, index) =>
    `<button type="button" class="assistant-suggestion" onclick="askAssistant(${JSON.stringify(question).replace(/"/g, '&quot;')})"><span aria-hidden="true">${['⌖', '♙', '◇', '↗', '▤', '◷'][index]}</span>${esc(question)}</button>`
  ).join('')}</div>`;
  const retrySeconds = assistantRetrySeconds();
  const inputDisabled = assistantBusy || retrySeconds > 0;
  const inputPlaceholder = retrySeconds ? `Disponible en ${retrySeconds} s` : 'Pregúntame sobre OT Consulting…';
  const retryButton = assistantRetryPending
    ? `<button type="button" class="assistant-retry" onclick="retryAssistant()" ${inputDisabled ? 'disabled' : ''}>${retrySeconds ? `Reintentar en ${retrySeconds} s` : 'Reintentar'}</button>`
    : '';
  const connectionText = assistantConnection === 'checking' || assistantConnection === 'unknown'
    ? 'Conectando con el servidor local…'
    : assistantConnection === 'ready'
      ? 'Gemini conectado'
      : assistantConnection === 'configured'
        ? 'Servidor local listo'
      : assistantConnection === 'unconfigured'
        ? 'Configura GEMINI_API_KEY en .env'
        : assistantConnection === 'error'
          ? 'Error al consultar Gemini'
        : 'No se pudo conectar al servidor local';
  const connectionClass = assistantConnection === 'ready' ? 'connected' : ['unconfigured', 'offline', 'error'].includes(assistantConnection) ? 'disconnected' : '';
  assistantScheduleRetryRefresh();
  setTimeout(assistantScrollToLatest, 0);
  return heading('Asistente IA','') + `<section class="assistant-panel">
    <div class="assistant-brand"><span class="assistant-mark" aria-hidden="true">✦</span><div><strong>OT Copilot — Powered by Gemini</strong><small>Información del prototipo · solo lectura</small></div><span class="assistant-connection ${connectionClass}" role="status">${esc(connectionText)}</span></div>
    ${welcome}
    ${suggestions}
    <div id="assistant-history" class="assistant-history" role="log" aria-live="polite">${messages}${assistantBusy ? '<div class="assistant-loading" role="status"><span class="assistant-typing"><i></i><i></i><i></i></span>OT Copilot está preparando una respuesta…</div>' : ''}</div>
    ${assistantError ? `<div class="assistant-error" role="alert"><span>${esc(assistantError)}</span>${retryButton}</div>` : ''}
    <div class="assistant-footer"><span>No incluyas datos personales ni salarios individuales. Se comparten cifras agregadas y alias.</span><button type="button" class="link" onclick="clearAssistantHistory()" ${assistantBusy || !assistantHistory.length ? 'disabled' : ''}>Limpiar conversación</button></div>
    ${assistantReferenceDetails(aliases)}
    <form class="assistant-composer" onsubmit="sendAssistant(event)"><textarea id="assistant-input" aria-label="Pregunta para OT Copilot" maxlength="1800" rows="2" placeholder="${esc(inputPlaceholder)}" ${inputDisabled ? 'disabled' : ''} onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();this.form.requestSubmit()}"></textarea><button type="submit" class="assistant-send" aria-label="Enviar mensaje" ${inputDisabled ? 'disabled' : ''}>➤</button></form>
  </section>`;
}

async function checkAssistantConnection() {
  assistantConnection = 'checking';
  if (page === 'assistant') render();
  try {
    const response = await fetch('/api/health', { headers: { Accept: 'application/json' } });
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error('El servidor respondió con un formato no válido. Intenta de nuevo.');
    }
    assistantConnection = response.ok && result.configured ? 'configured' : 'unconfigured';
    if (!response.ok) assistantError = 'No se pudo consultar el servidor local.';
  } catch {
    assistantConnection = 'offline';
  }
  if (page === 'assistant') render();
}

function saveAssistantRetryAt() {
  try {
    if (assistantRetryAt > 0) localStorage.setItem(ASSISTANT_RETRY_KEY, String(assistantRetryAt));
    else localStorage.removeItem(ASSISTANT_RETRY_KEY);
  } catch {
    assistantError = 'No se pudo guardar el tiempo de espera en este navegador.';
  }
}

async function requestAssistant(question, isRetry = false) {
  if (assistantBusy || !question) return;
  if (assistantRetrySeconds() > 0) {
    assistantError = `Espera ${assistantRetrySeconds()} segundos antes de volver a consultar.`;
    render();
    return;
  }
  if (isRetry && !assistantRetryPending) return;
  if (!isRetry) {
    assistantHistory.push({ role: 'user', text: question });
    assistantHistory = assistantHistory.slice(-24);
    assistantRetryQuestion = '';
    assistantRetryPending = false;
    assistantRetryAt = 0;
    saveAssistantRetryAt();
    saveAssistantHistory();
  }
  assistantError = '';
  assistantBusy = true;
  render();
  assistantScrollToLatest();
  try {
    const requestHistory = assistantHistory.slice(0, -1);
    while (requestHistory.length && requestHistory[requestHistory.length - 1].role === 'user') requestHistory.pop();
    requestHistory.push(assistantHistory[assistantHistory.length - 1]);
    const messages = requestHistory.slice(-12).map(message => ({
      role: message.role,
      text: sanitizeAssistantMessage(message.text)
    }));
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ messages, context: assistantContext() })
    });
    if (response.status === 429) {
      const requestedDelay = Number.parseInt(response.headers.get('Retry-After'), 10);
      assistantRetryAt = Date.now() + Math.min(3600, Math.max(1, Number.isFinite(requestedDelay) ? requestedDelay : 60)) * 1000;
      saveAssistantRetryAt();
    }
    const result = await response.json();
    if (!response.ok || typeof result.reply !== 'string') {
      throw new Error(result.error || 'No se recibió una respuesta válida.');
    }
    assistantHistory.push({ role: 'model', text: result.reply });
    assistantHistory = assistantHistory.slice(-24);
    saveAssistantHistory();
    assistantConnection = 'ready';
    assistantRetryQuestion = '';
    assistantRetryPending = false;
    assistantRetryAt = 0;
    saveAssistantRetryAt();
  } catch (error) {
    assistantError = error instanceof TypeError
      ? 'No se pudo conectar al servidor local. Inicia la aplicación con npm start.'
      : error.message || 'No se pudo obtener una respuesta. Intenta de nuevo.';
    assistantConnection = error instanceof TypeError ? 'offline' : 'error';
    assistantRetryPending = assistantHistory.at(-1)?.role === 'user';
    assistantRetryQuestion = assistantRetryPending ? assistantHistory.at(-1).text : '';
    assistantScheduleRetryRefresh();
  } finally {
    assistantBusy = false;
    render();
    assistantScrollToLatest();
  }
}

function sendAssistant(event) {
  if (event?.preventDefault) event.preventDefault();
  if (assistantBusy || assistantRetrySeconds() > 0) return;
  const question = $('assistant-input')?.value.trim();
  if (question) requestAssistant(question);
}

function retryAssistant() {
  if (!assistantRetryPending || assistantBusy || assistantRetrySeconds() > 0) return;
  requestAssistant(assistantRetryQuestion, true);
}

function askAssistant(question) {
  const input = $('assistant-input');
  if (input) input.value = question;
  sendAssistant();
}

async function copyAssistantResponse(index) {
  const message = assistantHistory[index];
  if (!message || message.role !== 'model') return;
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(message.text);
    assistantCopiedIndex = index;
    assistantError = '';
    render();
    setTimeout(() => {
      if (assistantCopiedIndex !== index) return;
      assistantCopiedIndex = -1;
      if (page === 'assistant') render();
    }, 1400);
  } catch {
    assistantError = 'No se pudo copiar la respuesta desde este navegador.';
    render();
  }
}

function clearAssistantHistory() {
  if (assistantBusy) return;
  if (assistantRetryTimer) clearTimeout(assistantRetryTimer);
  assistantRetryTimer = null;
  assistantHistory = [];
  assistantError = '';
  assistantRetryQuestion = '';
  assistantRetryPending = false;
  assistantRetryAt = 0;
  assistantCopiedIndex = -1;
  try {
    localStorage.removeItem(ASSISTANT_HISTORY_KEY);
    localStorage.removeItem(ASSISTANT_RETRY_KEY);
  } catch {
    assistantError = 'No se pudo borrar el historial local.';
  }
  render();
}
