/* Review-only local controls. No network, account, storage, publication or payment calls. */
(() => {
 const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
 const frozen=Object.freeze({product:'Téléviseur 43 pouces',quantity:1,budget:150000,zones:['Gounghin','Pissy','Patte d’Oie'],version:1});
 window.publishedFixture=frozen;window.reviewEvents=[];window.reviewKeys={};
 const note=(type,detail={})=>window.reviewEvents.push({type,...detail});
 const keyFor=kind=>window.reviewKeys[kind]||(window.reviewKeys[kind]='review-'+kind+(q('[data-command-phase]')?'-reviewed-new-version':'-original-command'));
 const once=(b,kind,type='command')=>{if(b.dataset.pending)return;b.dataset.pending='true';b.disabled=true;note(type,{kind,key:keyFor(kind),expectedVersion:q('[data-expected-version]')?.dataset.expectedVersion||'1',operation:q('[data-pending-operation]')?.dataset.pendingOperation||kind});};
 qa('[data-command]').forEach(b=>b.addEventListener('click',()=>once(b,b.dataset.command)));
 qa('[data-retry]').forEach(b=>b.addEventListener('click',()=>once(b,b.dataset.retry,'retry')));
 qa('[data-request-action]').forEach(b=>b.addEventListener('click',()=>note('open-action',{action:b.dataset.requestAction,confirmationRequired:['close','reopen-another'].includes(b.dataset.requestAction)})));
 qa('[data-open-request]').forEach(b=>b.addEventListener('click',()=>note('open-request',{status:b.dataset.openRequest})));
 qa('[data-open-thread]').forEach((b,i)=>b.addEventListener('click',()=>note('open-thread',{index:i,from:'request',requiresOffer:false})));
 qa('[data-open-offers]').forEach(b=>b.addEventListener('click',()=>note('open-offers')));
 const add=q('[data-add-zones]');
 if(add){const update=()=>{add.disabled=!qa('[data-add-zone]:checked').length;};qa('[data-add-zone]').forEach(e=>e.addEventListener('change',update));add.addEventListener('click',()=>{once(add,'add-zones');note('zones-payload',{added:qa('[data-add-zone]:checked').map(e=>e.value),defaultsChanged:false});});}
 const search=q('[data-zone-search]');if(search)search.addEventListener('input',()=>qa('.zonechoices .choice').forEach(e=>e.hidden=!e.textContent.toLocaleLowerCase('fr').includes(search.value.toLocaleLowerCase('fr'))));
 const edit=q('[data-edit-form]');
 if(edit){const fields=[...edit.querySelectorAll('input,textarea')];const value=()=>fields.map(e=>e.type==='checkbox'||e.type==='radio'?e.checked:e.value);const initial=JSON.stringify(value());
  const update=()=>{const dirty=initial!==JSON.stringify(value());const quantity=q('[data-quantity]').value;const validQ=/^\d+$/.test(quantity)&&Number(quantity)>=1&&Number(quantity)<=1000;const money=q('[data-budget]').value.replace(/[^0-9]/g,'');const validB=money&&Number(money)>0;q('[data-review-edit]').disabled=!dirty||!validQ||!validB;q('[data-no-changes]').hidden=dirty;const qty=q('[data-budget-quantity]');if(validQ)qty.textContent='Pour '+quantity+(Number(quantity)===1?' article au total.':' articles au total.');window.editDirty=dirty;};
  fields.forEach(e=>e.addEventListener('input',update));fields.forEach(e=>e.addEventListener('change',update));q('[data-review-edit]').addEventListener('click',()=>note('review-edit',{publishedUntouched:true}));}
 qa('[data-save-edit]').forEach(b=>b.addEventListener('click',()=>once(b,'edit','save-edit')));
 qa('[data-discard-edit]').forEach(b=>b.addEventListener('click',()=>note('discard-edit',{publishedUntouched:true})));
 qa('[data-keep-edit]').forEach(b=>b.addEventListener('click',()=>note('keep-edit')));
 qa('[data-continue-edit]').forEach(b=>b.addEventListener('click',()=>note('continue-edit',{retainChanges:true})));
 qa('[data-change-product],[data-choose-another]').forEach(b=>b.addEventListener('click',()=>note('choose-product',{publishedUntouched:true})));
 qa('[data-choose-model]').forEach(b=>b.addEventListener('click',()=>note('select-for-edit',{brand:b.dataset.chooseModel,publishedUntouched:true})));
 const words=q('[data-catalog-words]');if(words)words.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();note('catalog-search',{words:words.value,scope:'edit-request-zones',branchCounts:false});}});
 qa('[data-countdown]').forEach(el=>{let left=+el.dataset.seconds;el.dataset.remaining=String(left);window.advanceCountdown=(n=1)=>{if(left<=0)return;left=Math.max(0,left-n);el.dataset.remaining=String(left);el.querySelector('[data-countdown-copy]').textContent=left?'Trop d’essais. Réessaie dans 00:'+String(left).padStart(2,'0')+'.':'Tu peux réessayer.';if(left===0)qa('[data-wait-button]').forEach(b=>b.disabled=!q('[data-suggestion-answer]')?.value.trim());};if(!window.__freezeTimer)setInterval(()=>window.advanceCountdown(1),1000);});
 const answer=q('[data-suggestion-answer]');if(answer&&!answer.readOnly)answer.addEventListener('input',()=>{const send=q('[data-answer-send]');send.disabled=!answer.value.trim()||(Number(q('[data-countdown]')?.dataset.remaining||0)>0);});
 qa('[data-answer-send]').forEach(b=>b.addEventListener('click',()=>once(b,'suggestion-answer','send-answer')));
})();
