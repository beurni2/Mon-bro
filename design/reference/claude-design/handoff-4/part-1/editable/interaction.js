/* Local review interactions. No microphone, network, inference or persistence. */
const demo={messageCount:0,messageId:'message-demo-1',version:1,waiting:false,cancelled:false,confirmedPatches:0,inferenceCalls:0,consent:!document.querySelector('[data-consent-accept]'),recordingRequested:false,events:[],next:null};
window.monBroDemo=demo;
const $$=s=>[...document.querySelectorAll(s)];
const numberOf=s=>Number(s.replace(/[\s\u00a0\u202f]|F|CFA/g,''));
const money=n=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}).format(n)+'\u00a0F\u00a0CFA';
function rowState(r,state){r.dataset.status=state;const out=r.querySelector('[data-state-label]');const pro=r.dataset.pro==='true';out.textContent=state==='pending'?'à confirmer':state==='confirmed'?'✓ Confirmé':state==='typed'?(pro?'Saisi par vous':'Saisi par toi'):'Retiré';if(state==='typed'){const origin=r.querySelector(':scope > .sub');if(origin)origin.textContent=pro?'Valeur saisie par vous.':'Valeur saisie par toi.';}r.querySelector('[data-confirm]').disabled=state!=='pending';r.querySelector('[data-confirm]').textContent=state==='confirmed'?'✓ Confirmé':state==='typed'?'✓ Saisie validée':state==='removed'?'Valeur retirée':'Confirmer';r.querySelector('[data-remove]').textContent=state==='removed'?'Rétablir':'Retirer';refreshGate();}
function refreshGate(){
 const rows=$$('.proposal');const pending=rows.filter(r=>r.dataset.status==='pending').length;const product=rows.find(r=>r.dataset.field==='product');
 const send=document.getElementById('continue-values');const summary=document.getElementById('pending-summary');const offer=send?.dataset.next==='offer';
 const fees=document.getElementById('offer-fees');const goodFees=!!fees&&/^\d+$/.test(fees.value.trim())&&Number.isSafeInteger(Number(fees.value));
 const stock=document.getElementById('stock-confirmed');let valid=rows.length>0&&pending===0&&product?.dataset.status!=='removed';
 if(offer){valid=valid&&goodFees&&stock.checked;for(const id of ['price','warranty','validity'])valid=valid&&rows.find(r=>r.dataset.field===id)?.dataset.status!=='removed';}
 if(send)send.disabled=!valid;
 if(summary)summary.textContent=pending?pending+' valeur'+(pending>1?'s':'')+' à confirmer':!product||product.dataset.status==='removed'?'Choisis un produit pour continuer.':offer&&!valid?'Confirmez le stock et saisissez les frais.':'Toutes les valeurs ont été revues.';
 const total=document.getElementById('offer-total'),price=rows.find(r=>r.dataset.field==='price');
 if(total&&price&&['typed','confirmed'].includes(price.dataset.status)&&goodFees){total.textContent=money(numberOf(price.dataset.value)+Number(fees.value));}else if(total){total.textContent='À vérifier après confirmation du prix et saisie des frais.';}
 $$('[data-next="offer"]').forEach(b=>b.disabled=!valid);
 const preview=$$('.actions .btn').find(b=>b.textContent==='Prévisualiser mon offre');if(preview)preview.disabled=!valid;
}
$$('[data-confirm]').forEach(b=>b.addEventListener('click',()=>{const r=b.closest('.proposal');if(r.dataset.status==='pending'){demo.confirmedPatches++;rowState(r,'confirmed');}}));
$$('[data-edit]').forEach(b=>b.addEventListener('click',()=>{const r=b.closest('.proposal');r.querySelector('.edit-wrap').hidden=false;r.querySelector('input,textarea')?.focus();}));
$$('[data-save]').forEach(b=>b.addEventListener('click',()=>{
 const r=b.closest('.proposal'),input=r.querySelector('[data-edit-input]');let value=input.value.trim();const key=r.dataset.field;
 let valid=!!value;
 if(['budget','price'].includes(key)){const n=numberOf(value);valid=Number.isSafeInteger(n)&&n>0;if(valid)value=money(n);}
 if(['quantity','warranty','size'].includes(key)){const n=Number(value.replace(/\s*(mois|pouces)\s*$/,''));valid=Number.isSafeInteger(n)&&n>0;if(valid)value=String(n)+(key==='warranty'?' mois':key==='size'?' pouces':'');}
 if(!valid){input.setAttribute('aria-invalid','true');return;}
 input.removeAttribute('aria-invalid');r.dataset.value=value;r.querySelector('[data-value-text]').textContent=value;r.querySelector('.edit-wrap').hidden=true;demo.confirmedPatches++;rowState(r,'typed');
}));
$$('[data-choose-product]').forEach(b=>b.addEventListener('click',()=>{const r=b.closest('.proposal'),key=b.dataset.chooseProduct;const names={family:'Téléviseur 43 pouces',hisense43:'Hisense 43″ Smart TV Wi-Fi',tcl43:'TCL 43″ Smart TV Wi-Fi'};if(!(key in names)||(r.dataset.pro==='true'&&key!=='tcl43'))return;r.dataset.value=names[key];r.querySelector('.mediahead h2').textContent=names[key];r.querySelector('.mediahead .sub').textContent=key==='family'?'Famille · toutes marques':'43 pouces · Smart TV · Wi-Fi';r.querySelector('.imagekind').textContent=key==='family'?'représentative':'exacte';r.querySelector('.edit-wrap').hidden=true;rowState(r,'typed');}));
$$('[data-remove]').forEach(b=>b.addEventListener('click',()=>{const r=b.closest('.proposal');rowState(r,r.dataset.status==='removed'?'pending':'removed');}));
$$('#offer-fees,#stock-confirmed').forEach(e=>e.addEventListener('input',refreshGate));
$$('[data-next]').forEach(b=>b.addEventListener('click',()=>{demo.next={screen:b.dataset.next,values:Object.fromEntries($$('.proposal').filter(r=>r.dataset.status!=='removed').map(r=>[r.dataset.field,{value:r.dataset.value,status:r.dataset.status}]))};b.disabled=true;}));
function sendMessage(){if(demo.waiting||(document.getElementById('rate-message')&&rateRemaining>0))return;demo.waiting=true;demo.cancelled=false;demo.messageCount++;}
$$('[data-retry-message]').forEach(b=>b.addEventListener('click',sendMessage));
$$('[data-search-words]').forEach(e=>e.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();sendMessage();}}));
$$('[data-cancel-transcription]').forEach(b=>b.addEventListener('click',()=>{demo.cancelled=true;demo.waiting=false;demo.next={screen:'typed-search'};}));
$$('[data-cancel-analysis]').forEach(b=>b.addEventListener('click',()=>{demo.cancelled=true;demo.waiting=false;}));
demo.receiveAnswer=(version)=>!demo.cancelled&&version===demo.version;
demo.applyProposal=(id,value)=>{const r=$$('.proposal').find(x=>x.dataset.field===id);if(!r||r.dataset.status!=='pending')return false;r.dataset.value=value;return true;};
$$('[data-preference]').forEach(b=>b.addEventListener('click',()=>{demo.preference={resolution:['skip','Je ne sais pas'].includes(b.dataset.preference)?null:b.dataset.preference,importance:'preferred'};$$('[data-preference]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));}));
let rateRemaining=42;document.getElementById('rate-retry')?.addEventListener('click',sendMessage);demo.advanceRate=s=>{rateRemaining=Math.max(0,rateRemaining-s);const t=document.getElementById('rate-message'),b=document.getElementById('rate-retry');if(t)t.textContent=rateRemaining?'Trop d’essais. Réessaie dans 00:'+String(rateRemaining).padStart(2,'0')+'.':'Tu peux réessayer.';if(b)b.disabled=rateRemaining>0;};
let left=18,stopped=false;demo.announcements=['Enregistrement démarré.'];
function stopRecording(){if(stopped)return;stopped=true;left=0;demo.events.push('recording_stopped');demo.announcements.push('Enregistrement terminé.');const t=document.getElementById('recording-time');if(t)t.textContent='0:00';const b=document.getElementById('record-stop');if(b){b.disabled=true;b.textContent='Arrêté';}const live=document.getElementById('recording-announcement');if(live)live.textContent='Enregistrement terminé.';}
demo.advanceRecording=s=>{if(stopped)return;const old=left;left=Math.max(0,left-s);if(old>10&&left<=10)demo.announcements.push('10 secondes restantes.');const t=document.getElementById('recording-time');if(t)t.textContent='0:'+String(left).padStart(2,'0');if(!left)stopRecording();};
document.getElementById('record-stop')?.addEventListener('click',stopRecording);
$$('[data-consent-accept]').forEach(b=>b.addEventListener('click',()=>{demo.consent=true;demo.recordingRequested=true;}));
$$('[data-consent-decline]').forEach(b=>b.addEventListener('click',()=>{demo.recordingRequested=false;demo.next={screen:'typed-search'};}));
$$('[data-microphone]').forEach(b=>b.addEventListener('click',()=>{demo.next={screen:demo.consent?'phone-permission':'voice-consent'};}));
document.getElementById('withdraw-consent')?.addEventListener('click',()=>{demo.consent=false;document.getElementById('consent-active').hidden=true;document.getElementById('consent-none').hidden=false;});
let transcriptSent=false;$$('[data-transcript-continue]').forEach(b=>b.addEventListener('click',()=>{if(transcriptSent)return;transcriptSent=true;demo.messageCount++;demo.next={screen:'requirements-review',text:document.getElementById('transcript-text').value};b.disabled=true;}));
$$('[data-transcript-again]').forEach(b=>b.addEventListener('click',()=>{demo.next={screen:'record-again'};}));
$$('[data-merchant-question]').forEach(b=>b.addEventListener('click',()=>{demo.merchantQuestion=b.dataset.merchantQuestion;$$('[data-merchant-question]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));}));
$$('.merchant-product').forEach(e=>e.addEventListener('change',()=>{const count=new Set($$('.merchant-product:checked').map(x=>x.dataset.product)).size;document.getElementById('selection-count').textContent=count+' produit'+(count>1?'s':'')+' sélectionné'+(count>1?'s':'');document.getElementById('review-selection').disabled=!count;}));
document.getElementById('browse-family')?.addEventListener('change',e=>{document.getElementById('family-models').hidden=!e.target.checked;});
$$('textarea').forEach(e=>{const resize=()=>{e.style.height='auto';e.style.height=Math.max(80,e.scrollHeight+2)+'px';};e.addEventListener('input',resize);resize();});
refreshGate();
