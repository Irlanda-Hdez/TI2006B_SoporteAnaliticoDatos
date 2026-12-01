const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
for(const f of ['calculations.js','validations.js','app.js','forms.js','assistant.js','bootstrap.js'])new vm.Script(read(f));
const ctx=vm.createContext({window:{OTC_INITIAL_DATA:JSON.parse(read('data.json'))},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}});
vm.runInContext(read('calculations.js')+'\n'+read('validations.js')+'\n'+read('forms.js'),ctx);
ctx.state=vm.runInContext('seed()',ctx);ctx.selectedMonth='2026-11';ctx.lookup=(table,id)=>ctx.state[table].find(item=>item.id===id)?.name||id||'Sin definir';
vm.runInContext(read('assistant.js'),ctx);
const aiContext=vm.runInContext('assistantContext()',ctx),safeContext=JSON.stringify(aiContext);
assert.ok(aiContext.consultants.every(consultant=>/^Consultor \d{2}$/.test(consultant.alias)));
assert.equal(safeContext.includes(ctx.state.employees[0].name),false);assert.equal(safeContext.includes(ctx.state.employees[0].id),false);
assert.equal(aiContext.consultants.some(consultant=>Object.prototype.hasOwnProperty.call(consultant,'salary')),false);
const staffingBefore=aiContext.staffing[0].required;ctx.state.requirements.find(item=>item.project===ctx.state.projects[0].id).count++;
const updatedContext=vm.runInContext('assistantContext()',ctx);
assert.equal(updatedContext.staffing[0].required,staffingBefore+1);console.log('PASS: el contexto IA se recalcula desde el estado actual y anonimiza consultores.');
const formatted=ctx.assistantRenderMarkdown([
  '# Panorama',
  '',
  '## Evidencia',
  '',
  '**Margen:** *12%*',
  '',
  '| Proyecto | Margen |',
  '|:---|---:|',
  '| Proyecto 01 | 12% |',
  '',
  '- Revisar',
  '- Asignar',
  '',
  '1. Validar',
  '2. Aprobar',
  '',
  'Primera línea',
  'segunda línea',
  '',
  '---',
  '',
  '`const x = 1`',
  '',
  '```html',
  '<img src=x onerror=alert(1)>',
  '```',
  '<script>alert(1)</script>'
].join('\n'));
assert.match(formatted, /<h3>Panorama<\/h3>/);
assert.match(formatted, /<h4>Evidencia<\/h4>/);
assert.match(formatted, /<strong>Margen:<\/strong> <em>12%<\/em>/);
assert.match(formatted, /<ul><li>Revisar<\/li><li>Asignar<\/li><\/ul>/);
assert.match(formatted, /<ol><li>Validar<\/li><li>Aprobar<\/li><\/ol>/);
assert.match(formatted, /assistant-table-wrap/);
assert.match(formatted, /assistant-align-right/);
assert.match(formatted, /Primera línea<br>segunda línea/);
assert.match(formatted, /assistant-markdown-rule/);
assert.match(formatted, /<code>const x = 1<\/code>/);
assert.match(formatted, /assistant-code-block/);
assert.match(formatted, /&lt;img src=x onerror=alert\(1\)&gt;/);
assert.match(formatted, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.doesNotMatch(formatted, /<\/?(?:img|script)\b/i);
assert.doesNotMatch(formatted, /(?:\*\*|###)/);
console.log('PASS: Markdown del asistente se renderiza y escapa HTML no confiable.');
const result=vm.runInContext(`(()=>{const s=seed(),m=metrics(s,'2026-11');const p=by(s.projects,'P0002');let fixed=sum(months(p.start,p.end),x=>finance(s,p,x).revenue);let e=by(s.employees,'OTC001'),before=assignmentMonth(s,s.assignments[0],'2026-10').cost;e.comp.push({date:'2026-12-01',salary:99999,hours:176});let after=assignmentMonth(s,s.assignments[0],'2026-10').cost;let invalid=seed();invalid.assignments[0].employee='INEXISTENTE';return {valid:validateBackup(s).length,invalid:validateBackup(invalid).length,payrollError:Math.abs(m.pay-m.alloc-m.unalloc),fixed,original:p.amount,oldCost:before,newCost:after,coverage:m.cover.covered,total:m.cover.total,util:m.util,margin:m.margin,weighted:ratio(m.profit,m.rev),availability:m.avail<=m.denom,seedClone:seed().employees[0].comp.length===1}})()`,ctx);
assert.equal(result.valid,0);assert.ok(result.invalid>0);assert.ok(result.payrollError<.001);assert.ok(Math.abs(result.fixed-result.original)<.001);assert.equal(result.oldCost,result.newCost);assert.ok(result.coverage<=result.total);assert.equal(result.margin,result.weighted);assert.ok(result.availability);assert.ok(result.seedClone);console.log('PASS: sintaxis, respaldo válido y referencia inválida, nómina, precio fijo, costo histórico, cobertura, margen, disponibilidad, independencia de los datos iniciales.');console.log(result);
const plannerResult=vm.runInContext(`(()=>{const s=seed(),employee=by(s.employees,'OTC001'),need=by(s.requirements,'Q0001'),secondSkill=by(s.requirements,'Q0002').skills[0].id,firstSkill=need.skills[0].id;s.assignments=s.assignments.filter(a=>a.employee!==employee.id);s.assessments=s.assessments.filter(a=>a.employee!==employee.id);s.assessments.push({id:'TEST-SKILL',employee:employee.id,skill:firstSkill,level:3,date:s.settings.asof,status:'Validada'});const individualNeed={...need,start:'2026-11-30',end:'2026-12-01',hours:4,role:employee.role,skills:[{id:firstSkill,level:3},{id:secondSkill,level:3}]};const allSkills=match(s,employee,individualNeed),subset=match(s,employee,individualNeed,{skills:[{id:firstSkill,level:3}]});const team=seed(),q1=by(team.requirements,'Q0001'),q2=by(team.requirements,'Q0002'),e1=team.employees.find(e=>e.role===q1.role),e2=team.employees.find(e=>e.role===q2.role);q1.count=2;team.assignments=[];team.assessments=team.assessments.filter(a=>a.employee!==e1.id&&a.employee!==e2.id);team.assessments.push({id:'TEAM-SKILL-1',employee:e1.id,skill:q1.skills[0].id,level:q1.skills[0].level,date:team.settings.asof,status:'Validada'},{id:'TEAM-SKILL-2',employee:e2.id,skill:q2.skills[0].id,level:q2.skills[0].level,date:team.settings.asof,status:'Validada'});team.assignments.push({id:'TEAM-1',employee:e1.id,project:q1.project,role:q1.role,requirement:q1.id,start:q1.start,end:q1.end,hours:q1.hours,status:'Confirmada'},{id:'TEAM-2',employee:e2.id,project:q2.project,role:q2.role,requirement:q2.id,start:q2.start,end:q2.end,hours:q2.hours,status:'Confirmada'});const derived=projectSkillRequirements(team,q1.project),fullTeam=projectSkillCoverage(team,q1.project),staffing=coverage(team,q1.project).detail;for(const assignment of team.assignments)assignment.requirement='';const unlinkedStaffing=coverage(team,q1.project).detail;team.assignments=team.assignments.filter(a=>a.id!=='TEAM-2');const partialTeam=projectSkillCoverage(team,q1.project),partialStaff=coverage(team,q1.project).detail.find(row=>row.q.id===q1.id);return{allSkills:allSkills.ok,subset:subset.ok,derived:derived.map(skill=>skill.id+':'+skill.level).sort().join('|'),required:[q1.skills[0].id+':'+q1.skills[0].level,q2.skills[0].id+':'+q2.skills[0].level].sort().join('|'),fullStatuses:fullTeam.map(skill=>skill.status).join('|'),staffing:staffing.map(row=>row.staffingStatus).join('|'),unlinkedAssigned:unlinkedStaffing.map(row=>row.assigned).join('|'),partialStatuses:partialTeam.map(skill=>skill.status).join('|'),partialStaff:partialStaff.staffingStatus}})()`,ctx);
assert.equal(plannerResult.allSkills,false);assert.equal(plannerResult.subset,true);assert.deepEqual(plannerResult.derived,plannerResult.required);assert.equal(plannerResult.fullStatuses,'Cubierto|Cubierto');assert.ok(plannerResult.staffing.includes('Parcialmente cubierta'));assert.equal(plannerResult.unlinkedAssigned,'1|1');assert.ok(plannerResult.partialStatuses.includes('Sin cobertura'));assert.equal(plannerResult.partialStaff,'Parcialmente cubierta');console.log('PASS: selección de subconjunto de habilidades y cobertura colectiva/ parcial del equipo.');console.log(plannerResult);
const assignmentResult=vm.runInContext(`(()=>{const s=seed(),q=by(s.requirements,'Q0001'),e=s.employees.find(x=>x.role===q.role),skill=q.skills[0];s.requirements=[q];s.assignments=[];s.times=[];s.assessments=s.assessments.filter(a=>a.employee!==e.id);s.assessments.push({id:'ASSIGN-SKILL',employee:e.id,skill:skill.id,level:skill.level,date:s.settings.asof,status:'Validada'});state=s;const assignment={id:'TEST-ASSIGN',employee:e.id,project:q.project,role:q.role,requirement:q.id,skillRequirements:[{id:skill.id,level:skill.level}],start:maxDate(q.start,s.settings.asof),end:q.end,hours:q.hours,billable:q.hours,rate:850,status:'Confirmada',review:'',exception:''};let accepted=true,assignmentError='';try{validateAssignment(assignment,'')}catch(error){accepted=false;assignmentError=error.message}s.assignments.push(assignment);const validBackup=validateBackup(s);const invalid=JSON.parse(JSON.stringify(s));invalid.assignments[0].skillRequirements[0].level=Math.max(0,skill.level-1);return{accepted,assignmentError,validBackup:validBackup.length,invalidBackup:validateBackup(invalid).length}})()`,ctx);
console.log(assignmentResult);assert.equal(assignmentResult.accepted,true);assert.equal(assignmentResult.validBackup,0);assert.ok(assignmentResult.invalidBackup>0);console.log('PASS: la validación de asignación respeta el subconjunto elegido y conserva su integridad en respaldos.');
