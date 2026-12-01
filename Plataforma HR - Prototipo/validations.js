function validateAssignment(v,id){
 dates(v.start,v.end);requireReview(v.end,v.review,v.start);if(v.end&&days(v.start,v.end)>730)err('El periodo máximo de la demo es 24 meses.');
 let e=by(state.employees,v.employee),p=by(state.projects,v.project);if(!e||!p)err('Selecciona registros válidos.');
 if(v.start<p.start||(p.end&&(!v.end||v.end>p.end)))err('Las fechas deben estar dentro del proyecto.');if(v.billable>v.hours)err('Las horas facturables no pueden superar las planeadas.');
 if(v.skillRequirements!==undefined){
  if(!v.requirement||!Array.isArray(v.skillRequirements))err('Las habilidades seleccionadas requieren un requerimiento de proyecto válido.');
  let projectSkills=projectSkillRequirements(state,p.id),seen=new Set;
  for(const skill of v.skillRequirements){let minimum=projectSkills.find(item=>item.id===skill?.id);if(!minimum||seen.has(skill.id)||!Number.isInteger(skill.level)||skill.level<minimum.level||skill.level>4)err('Las habilidades seleccionadas deben pertenecer a los requerimientos del proyecto y respetar sus niveles mínimos.');seen.add(skill.id)}
 }
 if(v.status==='Confirmada'){
  if(!e.eligible||!active(e,v.start)||e.end&&(!v.end||e.end<v.end))err('El colaborador no es elegible durante todo el periodo.');
  if(!['Planeación','En curso'].includes(p.status))err('El proyecto no permite nuevas asignaciones.');
  if(p.model==='Por hora'&&v.billable>0&&v.rate<=0)err('Se requiere tarifa de venta para horas facturables.');
  let aa=validAssignments(state).filter(a=>a.employee===e.id&&a.id!==id),violations=[];
  if(!by(state.roles,e.role)?.multi&&aa.some(a=>overlap(v.start,v.end,a.start,a.end)))violations.push('política de simultaneidad');
  let end=v.end||maxDate(state.settings.horizon,v.start);
  for(let d=v.start;d<=end;d=add(d,1)){if(!weekdays(d,d,state.settings.holidays))continue;let h=v.hours/Math.max(1,weekdays(d.slice(0,7)+'-01',monthEnd(d.slice(0,7)),state.settings.holidays));if(!compAt(e,d)?.salary)err('Costo laboral pendiente para la vigencia.');if(sum(aa,a=>dailyPlan(state,a,d))+h>dayCap(state,e,d)-dayBlock(state,e,d)+.01){violations.push('capacidad excedida');break}}
  if(!v.requirement&&state.requirements.some(q=>q.project===p.id))violations.push('requerimiento de personal no vinculado');
  if(v.requirement){
   let q=by(state.requirements,v.requirement);if(!q||q.project!==p.id)err('El requerimiento no corresponde al proyecto.');
   if(v.start>maxDate(q.start,state.settings.asof)||v.end&&v.end<q.end||v.hours<q.hours)violations.push('cobertura insuficiente de fechas u horas');
   let m=match(state,e,{...q,start:maxDate(q.start,state.settings.asof)},{exclude:id,skills:v.skillRequirements??q.skills});if(!m.ok)violations.push(...m.why);
   let filled=validAssignments(state).filter(a=>a.id!==id&&a.requirement===q.id).length;if(filled>=q.count)err('Las plazas de este requerimiento ya están comprometidas.')
  }
  if(violations.length&&!v.exception.trim())err('Conflicto: '+[...new Set(violations)].join(', ')+'. Ajusta la asignación o documenta una excepción autorizada (simulada).')
 }
}
function validateTime(t,id,rows=state.times){let a=by(state.assignments,t.assignment);if(!by(state.employees,t.employee))err('Colaborador inválido.');if(t.assignment&&(!a||a.employee!==t.employee||a.status!=='Confirmada'||!overlap(t.date,t.date,a.start,a.end)))err('La asignación no corresponde al colaborador o fecha.');if(!t.assignment&&t.activity.includes('proyecto')||!t.assignment&&t.activity==='Consultoría facturable')err('La actividad de proyecto requiere asignación.');if(!t.assignment&&t.billable>0)err('Las actividades internas no son facturables.');if(!Number.isFinite(t.hours)||!Number.isFinite(t.billable)||t.hours<=0||t.hours>24||t.billable<0||t.billable>t.hours)err('Horas inválidas.');if(rows.some(x=>x.id!==id&&x.employee===t.employee&&x.assignment===t.assignment&&x.date===t.date&&x.activity===t.activity))err('Registro duplicado para fecha, actividad y asignación.');if(sum(rows.filter(x=>x.id!==id&&x.employee===t.employee&&x.date===t.date&&x.status!=='Rechazada'),x=>x.hours)+t.hours>24)err('Las horas diarias superan 24.');if(t.status==='Aprobada'&&!t.approver.trim())err('Identifica al responsable de aprobación.')}
// Validate operational JSON directly; independent of any analytical export.
function validateBackup(s){
 const errors=[];const bad=x=>errors.push(x);const arrays=['departments','roles','skills','clients','employees','assessments','projects','requirements','assignments','times','blocks','policies','audit'];
 if(!s||s.version!==1||!arrays.every(k=>Array.isArray(s[k]))||!s.settings||!s.dismissed)return ['Formato o versión de respaldo incompatible'];
 const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&iso(x)===x;
 const num=(x,min=0)=>typeof x==='number'&&Number.isFinite(x)&&x>=min;
 const sets={};for(const k of arrays.filter(k=>!['policies','audit'].includes(k))){sets[k]=new Set;for(const r of s[k]){if(!r||typeof r.id!=='string'||!r.id||sets[k].has(r.id))bad(k+': ID faltante o duplicado');else sets[k].add(r.id)}}
 if(errors.length)return errors;
 const ref=(r,k,t,optional=false)=>{if(!(optional&&!r[k])&&!sets[t].has(r[k]))bad(r.id+': referencia inválida '+k)};
 const span=(r,a,b,optional=false)=>{if(!date(r[a])||(!(optional&&!r[b])&&(!date(r[b])||r[b]<r[a])))bad(r.id+': periodo inválido')};
 const cfg=s.settings;if(!date(cfg.asof)||!date(cfg.horizon)||cfg.horizon<cfg.asof||!Array.isArray(cfg.holidays)||!cfg.holidays.every(date)||!num(cfg.reference,1)||!num(cfg.overhead)||!num(cfg.reviewMonths,1)||!num(cfg.marginTolerance))bad('Configuración inválida');
 for(const r of s.roles)ref(r,'dept','departments');
 for(const r of s.employees){ref(r,'dept','departments');ref(r,'role','roles');span(r,'hire','end',true);if(!Array.isArray(r.comp)||r.comp.some(c=>!c||!date(c.date)||!num(c.hours,1)||(c.salary!==null&&!num(c.salary))))bad(r.id+': historial de costos inválido')}
 for(const r of s.assessments){ref(r,'employee','employees');ref(r,'skill','skills');if(!date(r.date)||!Number.isInteger(r.level)||r.level<1||r.level>4)bad(r.id+': evaluación inválida')}
 for(const r of s.projects){ref(r,'client','clients');ref(r,'manager','employees',true);span(r,'start','end',true);if(!['Por hora','Precio fijo','Recurrente','Paquete de horas'].includes(r.model))bad(r.id+': modalidad inválida')}
 for(const r of s.requirements){ref(r,'project','projects');ref(r,'role','roles');span(r,'start','end');if(!num(r.hours,1)||!Number.isInteger(r.count)||r.count<1||!Array.isArray(r.skills)||r.skills.some(k=>!k||!sets.skills.has(k.id)||!Number.isInteger(k.level)||k.level<1||k.level>4))bad(r.id+': requerimiento inválido')}
 for(const r of s.assignments){ref(r,'employee','employees');ref(r,'project','projects');ref(r,'role','roles');ref(r,'requirement','requirements',true);span(r,'start','end',true);if(!num(r.hours)||!num(r.billable)||r.billable>r.hours||!num(r.rate))bad(r.id+': horas o tarifa inválida');if(r.requirement&&by(s.requirements,r.requirement)?.project!==r.project)bad(r.id+': requerimiento de otro proyecto');if(r.skillRequirements!==undefined){const projectSkills=projectSkillRequirements(s,r.project),selected=new Set;if(!r.requirement||!Array.isArray(r.skillRequirements))bad(r.id+': habilidades seleccionadas inválidas');else for(const skill of r.skillRequirements){const minimum=projectSkills.find(item=>item.id===skill?.id);if(!minimum||selected.has(skill.id)||!Number.isInteger(skill.level)||skill.level<minimum.level||skill.level>4)bad(r.id+': habilidad seleccionada fuera de los requerimientos del proyecto');selected.add(skill.id)}}}
 for(const r of s.times){ref(r,'employee','employees');ref(r,'assignment','assignments',true);if(!date(r.date)||!num(r.hours)||r.hours>24||!num(r.billable)||r.billable>r.hours)bad(r.id+': registro de horas inválido');if(r.assignment&&by(s.assignments,r.assignment)?.employee!==r.employee)bad(r.id+': asignación de otro colaborador')}
 for(const r of s.blocks){ref(r,'employee','employees');span(r,'start','end');if(!num(r.hours))bad(r.id+': horas inválidas')}
 if(s.policies.some(p=>!p||!date(p.date)||!num(p.overhead)))bad('Políticas de costo inválidas');
 return errors;
}
