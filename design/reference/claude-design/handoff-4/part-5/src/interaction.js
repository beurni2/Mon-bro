/* Local fixture controls only. No network, account, payment or persistent storage access. */
(() => {
 const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
 window.reviewEvents=[];window.reviewKeys={};window.savedPreferenceFixture=Object.freeze(['Gounghin','Pissy','Patte d’Oie']);
 const note=(type,detail={})=>window.reviewEvents.push({type,...detail});
 const keyFor=kind=>window.reviewKeys[kind]||(window.reviewKeys[kind]='review-'+kind+'-original-command');
 const once=(b,kind,extra={})=>{if(b.disabled||b.dataset.pending)return;b.dataset.pending='true';b.disabled=true;note('command',{kind,key:keyFor(kind),version:q('[data-expected-version]')?.dataset.expectedVersion||'1',...extra});};
 const error=q('[data-focus-error]');if(error)error.focus({preventScroll:true});
 qa('[data-retry]').forEach(b=>b.addEventListener('click',()=>once(b,b.dataset.retry,{retry:true,mutatesCodeOnRead:false})));
 const cancel=q('[data-cancel-reservation]');if(cancel)cancel.addEventListener('click',()=>{if(cancel.disabled)return;once(cancel,'cancel-reservation');const keep=q('[data-keep-reservation]');if(keep)keep.disabled=true;});
 const openCancel=q('[data-open-cancel]');if(openCancel)openCancel.addEventListener('click',()=>note('open-cancel-confirmation'));
 const keepReservation=q('[data-keep-reservation]');if(keepReservation)keepReservation.addEventListener('click',()=>{if(!keepReservation.disabled)note('keep-reservation');});
 const keepCode=q('[data-keep-code]');if(keepCode)keepCode.addEventListener('click',()=>{q('[data-reissue-prompt]').hidden=true;note('keep-current-code');});
 const reissue=q('[data-reissue-code]');
 const hideCode=()=>{const area=q('[data-code-area]');if(area){area.replaceChildren();const p=document.createElement('p');p.className='sub';p.textContent='Remplacement en cours…';area.append(p);}};
 if(reissue)reissue.addEventListener('click',()=>{if(reissue.disabled||reissue.dataset.pending)return;once(reissue,'code-reissue');hideCode();if(keepCode)keepCode.disabled=true;});
 /* A fixture callback for a confirmed, authorized current-code read; never called automatically. */
 window.applyConfirmedPickupCode=(digits,confirmed=false)=>{if(!confirmed||q('[data-surface=B23]')?.dataset.codeAuthorized!=='true'||!/^\d{6}$/.test(digits))return false;const area=q('[data-code-area]');if(!area)return false;area.replaceChildren();const p=document.createElement('p');p.className='pickup-code';p.dataset.codeDigits='';p.textContent=digits;p.setAttribute('aria-label','Ton code de retrait : '+[...digits].join(' '));area.append(p);const prompt=q('[data-reissue-prompt]');if(prompt)prompt.hidden=true;const msg=document.createElement('p');msg.className='body';msg.setAttribute('role','status');msg.textContent='Ton nouveau code est affiché. L’ancien ne fonctionne plus.';area.parentElement.append(msg);note('confirmed-code-read',{digitsLogged:false});return true;};
 const review=q('[data-review-state]');
 if(review){const state=review.dataset.reviewState;const publish=q('[data-publish-review]');const comment=q('[data-review-comment]');let originalBody=null;
  const read=()=>({ratings:Object.fromEntries(qa('.score-aspect').map(el=>[el.dataset.aspect,Number(el.querySelector('input:checked')?.value||0)])),comment:comment.value});
  if(state==='unknown')originalBody=read();
  const phoneLike=s=>/(?:\+?226[\s.-]*)?(?:\d[\s.-]*){8,}/.test(s);
  const update=()=>{const data=read();qa('.score-aspect').forEach(el=>{const val=el.querySelector('input:checked')?.value;el.querySelector('[data-score-summary]').textContent=val?'Ta note : '+val+' sur 5':'Choisir de 1 à 5';});const invalid=phoneLike(data.comment);const error=q('#f-ton-commentaire-facultatif-error');if(error){error.hidden=!invalid;comment.setAttribute('aria-invalid',String(invalid));comment.classList.toggle('invalid',invalid);comment.classList.toggle('focus',invalid);}publish.disabled=state==='offline'||Object.values(data.ratings).some(x=>!x)||invalid;};
  qa('.score-aspect input').forEach(e=>e.addEventListener('change',update));comment.addEventListener('input',update);
  publish.addEventListener('click',()=>{if(publish.disabled)return;const body=originalBody||read();once(publish,'publish-review',{body,scope:'branch-public-review',nameIncluded:false});qa('.score-aspect input').forEach(e=>e.disabled=true);comment.readOnly=true;});
 }
 const selectedZones=()=>qa('[data-zone-choice]:checked').map(x=>x.value);
 const savePrefs=q('[data-save-preferences]'),saveGuest=q('[data-save-guest-zones]');
 const updateZones=()=>{const chosen=selectedZones();const count=q('[data-zone-count]');if(count)count.textContent=chosen.length===1?'1 zone sélectionnée':chosen.length+' zones sélectionnées';if(saveGuest)saveGuest.disabled=!chosen.length;if(savePrefs&&q('[data-connectivity=offline]')===null)savePrefs.disabled=!chosen.length;const pending=q('[data-prefs-pending]');if(pending)pending.hidden=JSON.stringify(chosen)===JSON.stringify(window.savedPreferenceFixture);};
 qa('[data-zone-choice]').forEach(x=>x.addEventListener('change',updateZones));
 const filter=q('[data-zone-search]');if(filter&&!filter.readOnly)filter.addEventListener('input',()=>qa('.zone-options .choice').forEach(e=>e.hidden=!e.textContent.toLocaleLowerCase('fr').includes(filter.value.toLocaleLowerCase('fr'))));
 const profile=q('[data-edit-profile]');if(profile)profile.addEventListener('click',()=>{q('[data-profile-editor]').hidden=false;q('[data-draft-name]').focus();});
 const editZones=q('[data-edit-zones]');if(editZones)editZones.addEventListener('click',()=>{const editor=q('[data-zone-editor]');editor.hidden=false;if(q('[data-connectivity=offline]')){editor.replaceChildren();const p=document.createElement('p');p.textContent='Connexion impossible. Tes choix sont conservés sur cet écran.';editor.append(p);note('offline-zone-read-blocked');}else note('open-zone-editor');});
 if(savePrefs)savePrefs.addEventListener('click',()=>once(savePrefs,'save-preferences',{zones:selectedZones().length?selectedZones():q('[data-preferences-mode]')?.dataset.preferencesMode==='archived'?['Gounghin','Patte d’Oie']:[...window.savedPreferenceFixture],dropsArchived:q('[data-preferences-mode]')?.dataset.preferencesMode==='archived'}));
 if(saveGuest)saveGuest.addEventListener('click',()=>{if(saveGuest.disabled)return;saveGuest.disabled=true;note('guest-zones-local-only',{zones:selectedZones(),serverCalls:0});});
})();
