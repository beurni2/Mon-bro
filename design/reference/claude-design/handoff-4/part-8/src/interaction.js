// Local review prototype only. No API call, account access, decision or payment is made.
window.__localAttempts = new Map();
document.addEventListener('click',e=>{
 const b=e.target.closest('button,a');if(!b)return;
 if(b.matches('[aria-disabled=true],:disabled')){e.preventDefault();return;}
 if(b.dataset.copy){e.preventDefault();navigator.clipboard?.writeText(b.dataset.copy).then(()=>b.textContent='Référence copiée.').catch(()=>{});return;}
 if(b.hasAttribute('data-menu')){let box=document.querySelector('.mobile-menu');let on=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!on));box.innerHTML=on?'':'<nav class="stack" aria-label="Navigation Studio">'+(document.querySelector('.pagecontext')?.textContent.includes('Accès Support')?['Marchés','Demandes et offres','Litiges']:['Marchés','Catalogue','Boutiques','Demandes et offres','Finances','Litiges','Paramètres']).map(n=>'<a class="btn text" href="#">'+n+'</a>').join('')+'</nav>';return;}
 if(b.dataset.filter!==undefined){let row=b.parentElement;for(let p of row.querySelectorAll('button')){p.setAttribute('aria-pressed',String(p===b));p.classList.toggle('selected',p===b);}return;}
 if(b.dataset.go){e.preventDefault();let found=window.FRAME_ROUTES?.[b.dataset.go];if(found)location.href=found;return;}
 if(b.dataset.send){e.preventDefault();let f=b.closest('form');if(f&&!f.reportValidity())return;let body=f?new FormData(f):null;let key=b.dataset.send;let serialized=f?[...f.querySelectorAll('textarea,input,select')].map(x=>[x.id,x.value,x.checked]).join('|'):key;if(!window.__localAttempts.has(key+serialized))window.__localAttempts.set(key+serialized,'local-'+(window.__localAttempts.size+1));b.dataset.operationKey=window.__localAttempts.get(key+serialized);b.classList.add('pressed');}
});
document.addEventListener('submit',e=>e.preventDefault());
document.addEventListener('input',e=>{let f=e.target.closest('form');if(!f)return;let held=f.querySelector('[data-send][aria-disabled]');if(held){let fields=[...f.querySelectorAll('[required]')],r=f.querySelector('input[type=radio]');let ok=fields.every(x=>x.value.trim())&&(!r||f.querySelector('input[type=radio]:checked'));held.setAttribute('aria-disabled',String(!ok));}});
document.addEventListener('change',e=>e.target.dispatchEvent(new Event('input',{bubbles:true})));
