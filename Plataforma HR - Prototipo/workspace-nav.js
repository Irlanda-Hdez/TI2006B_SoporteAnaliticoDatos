(() => {
  function installLogout(){
    const side=document.getElementById('sidebar')||document.querySelector('aside.ws-side');
    if(!side||document.getElementById('ot-logout'))return;
    const button=document.createElement('button');
    button.id='ot-logout';button.type='button';button.className='nav';
    button.style.cssText='color:var(--red,#b91c1c);border-top:1px solid var(--line,#e3e6eb);border-radius:0;margin-top:16px;padding-top:14px';
    button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17l5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/></svg><span>Cerrar sesión</span>';
    button.addEventListener('click',async()=>{
      if(!window.confirm('¿Cerrar sesión en HR Management? Tendrás que volver a conectar Calendar y Drive.'))return;
      button.disabled=true;
      try{
        const res=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:'{}'});
        if(!res.ok)throw new Error('logout');
        window.location.replace('/');
      }catch{button.disabled=false;window.alert('No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.');}
    });
    const foot=side.querySelector('.sidebarfoot')||side.querySelector('p.muted.small');
    if(foot)side.insertBefore(button,foot);else side.append(button);
  }
  function install(){
    installLogout();
    if(document.querySelector('aside.ws-side'))return;
    const nav=document.getElementById('nav');
    if(nav&&!document.getElementById('workspace-navigation')){
      const a=document.createElement('a');a.id='workspace-navigation';a.className='nav';a.href='/workspace';a.style.textDecoration='none';a.textContent='▦  Integraciones';nav.after(a);
    }
    if(!nav&&!document.getElementById('workspace-navigation')){const a=document.createElement('a');a.id='workspace-navigation';a.href='/workspace';a.textContent='Integraciones';a.style.cssText='position:fixed;bottom:16px;left:16px;z-index:1000;background:#b91c1c;color:white;padding:10px;border-radius:8px';document.body.append(a);}
    const main=document.getElementById('main');const h=main?.querySelector('.heading');if(!h||h.querySelector('[data-workspace]'))return;
    const name=h.querySelector('h1')?.textContent||'';let target,label;
    if(/planeador|asignaciones/i.test(name)){target='calendar';label='Google Calendar';}else if(/proyectos|habilidades/i.test(name)){target=/habilidades/i.test(name)?'evidence':'drive';label='Google Drive';}else return;
    const link=document.createElement('a');link.dataset.workspace='1';link.href='/workspace#'+target;link.textContent=label;link.style.cssText='display:inline-block;color:#b91c1c;font-weight:600;padding:8px';(h.querySelector('.actions')||h).append(link);
  }
  window.addEventListener('pageshow',event=>{if(event.persisted)window.location.reload();});
  let scheduled=false;const obs=new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;install();});}});obs.observe(document.body,{childList:true,subtree:true});install();
})();
