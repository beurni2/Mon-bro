/* Local review prototype. No network, payment, account access or persistence. */
(() => {
 const q=s=>document.querySelector(s), qa=s=>[...document.querySelectorAll(s)];
 window.reviewEvents=[]; window.reviewKeys={};
 const error=q("[data-focus-error]");if(error)error.focus({preventScroll:true});
 const note=(type,detail={})=>window.reviewEvents.push({type,...detail});
 const keyFor=kind=>window.reviewKeys[kind]||(window.reviewKeys[kind]='review-'+kind+'-same-delivery');
 const dispatch=(kind)=>{const key=keyFor(kind);note('retry',{kind,key});};
 qa('[data-retry]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.pending)return;b.dataset.pending='true';b.disabled=true;dispatch(b.dataset.retry);b.setAttribute('aria-busy','true');}));
 const search=q('[data-search-form]');if(search){let pending=false;const submit=()=>{if(pending)return;pending=true;q('[data-search-submit]').disabled=true;note('search',{words:q('[data-search-input]').value,limit:20});};search.addEventListener('submit',e=>{e.preventDefault();submit();});q('[data-search-submit]').addEventListener('click',submit);q('[data-search-input]').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submit();}});}
 qa('[data-send-once]').forEach(b=>b.addEventListener('click',()=>{const kind=b.dataset.sendOnce;if(b.dataset.pending)return;b.dataset.pending='true';b.disabled=true;note('send',{kind,key:keyFor(kind)});}));
 qa('[data-countdown]').forEach(el=>{let left=+el.dataset.seconds;const kind=el.dataset.countdown;window.advanceCountdown=(n=1)=>{if(left<=0)return;left=Math.max(0,left-n);const time='00:'+String(left).padStart(2,'0');el.querySelector('[data-countdown-copy]').textContent=left?'Trop d’essais. Réessaie dans '+time+'.':'Tu peux réessayer.';if(left===0){if(kind==='count'){note('read-count',{automatic:true});el.querySelector('[data-countdown-copy]').textContent='Recherche des boutiques de tes zones…';}else qa('[data-wait-button]').forEach(b=>b.disabled=false);}};if(!window.__freezeTimer)setInterval(()=>window.advanceCountdown(1),1000);});
 const continueButton=q('[data-compose-continue]');if(continueButton)continueButton.addEventListener('click',()=>{const size=q('[data-size]');if(size&&(!size.value.trim()||!Number.isFinite(Number(size.value))||Number(size.value)<=0)){size.setAttribute('aria-invalid','true');size.focus();note('required-error');return;}note('next-zones');});
 const size=q('[data-size]');if(size)size.addEventListener('input',()=>{const valid=Number(size.value)>0;size.setAttribute('aria-invalid',String(!valid));q('#f-taille-d-cran-obligatoire-error').hidden=valid;});
 const invalidateCount=()=>{const p=q('[data-preview]');if(p)p.disabled=true;note('await-fresh-count');};
 const closed=q('[data-closed-zone]');if(closed)closed.addEventListener('change',()=>{if(!closed.checked){invalidateCount();note('read-count',{temporaryZones:[],defaults:['Gounghin','Pissy','Patte d’Oie']});}});
 qa('[data-temp-zone]').forEach(e=>e.addEventListener('change',()=>{invalidateCount();note('temporary-zone',{zone:e.value,selected:e.checked,defaultsChanged:false});}));
 const filter=q('[data-zone-search]');if(filter)filter.addEventListener('input',()=>qa('.zonelist .choice').forEach(e=>e.hidden=!e.textContent.toLocaleLowerCase('fr').includes(filter.value.toLocaleLowerCase('fr'))));
 const closeZones=q('[data-close-zones]');if(closeZones)closeZones.addEventListener('click',()=>q('.zonelist').hidden=true);
 const msg=q('[data-message]');if(msg&&!msg.readOnly)msg.addEventListener('input',()=>{q('[data-send-once=message]').disabled=!msg.value.trim();});
 const rp=q('[data-report-panel]');if(rp){const update=()=>{const checked=q('[name=report-reason]:checked');const comment=q('[data-report-comment]');const other=checked?.value==='other';comment.required=other;const good=checked&&(!other||comment.value.trim());q('[data-report-submit]').disabled=rp.dataset.outcome==='unknown'||!good;};qa('[data-report-reason]').forEach(e=>e.addEventListener('change',update));q('[data-report-comment]').addEventListener('input',update);q('[data-report-submit]').addEventListener('click',()=>{note('send-report',{key:keyFor('report')});q('[data-report-submit]').disabled=true;});q('[data-report-cancel]').addEventListener('click',()=>rp.hidden=true);}
 const edit=q('[data-edit-contact]');if(edit)edit.addEventListener('click',()=>{const e=q('[data-contact-field]');e.focus();e.select();});
 const remove=q('[data-remove-photo]');if(remove)remove.addEventListener('click',()=>{q('.referencephoto').hidden=true;remove.disabled=true;note('remove-photo');});
 qa('[data-close-dialog]').forEach(b=>b.addEventListener('click',()=>{q('.modalpanel').hidden=true;q('.modalshade').hidden=true;q('.modalunder').removeAttribute('inert');q('.modalunder').removeAttribute('aria-hidden');note('close-dialog');}));
 const decline=q('[data-decline]');if(decline)decline.addEventListener('click',()=>{decline.disabled=true;note('decline',{key:keyFor('decline')});});
})();
