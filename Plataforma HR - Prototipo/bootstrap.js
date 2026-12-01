// Load the editable JSON first, then classic scripts (existing inline handlers remain available).
(async()=>{try{
 const res=await fetch('data.json',{cache:'no-store'});if(!res.ok)throw Error('No se pudo cargar data.json');
 window.OTC_INITIAL_DATA=await res.json();
 for(const file of ['calculations.js','validations.js','app.js','forms.js','assistant.js'])await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=file;script.onload=resolve;script.onerror=()=>reject(Error('No se pudo cargar '+file));document.body.appendChild(script)});
 render();
}catch(e){const el=document.getElementById('main');el.textContent='No se pudo iniciar el prototipo. Inicia la aplicación con npm start y abre http://127.0.0.1:3000. '+e.message;console.error(e)}})();
