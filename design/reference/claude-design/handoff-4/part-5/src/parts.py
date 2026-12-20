from ui import *
from typography import french_text
import json
COPY=json.loads((root/'sources/buyer.json').read_text())
EXPECTED=json.loads((root/'sources/expected-states.json').read_text())
PRODUCT='Hisense 43″ Smart TV Wi-Fi';WEND='Wend Électronique · Pissy';AWA='Maison Awa · Gounghin'
RES='R-4102';RECEIPT='A-3218';DEADLINE='3 décembre à 14 h'
ZONES=['Gounghin','Pissy','Patte d’Oie'];OPEN_ZONES=ZONES+['Ouaga 2000']
ASPECTS=COPY['receipt']['review']['aspects'];SCORES={'priceCompliance':5,'accuracy':5,'availability':4,'service':5,'collection':4}
COMMENT='Produit conforme, retrait bien organisé.'
RESPONSE='Merci pour votre avis. Toute l’équipe de Wend Électronique vous attend pour vos prochains achats.'
PUBLIC_COPY='Tes cinq notes, ton commentaire et le badge « Achat vérifié », avec le mois de ton achat, seront visibles sur la fiche de cette boutique. Ton nom ne sera pas affiché. La boutique pourra ajouter une seule réponse.'

def c(section,key,**values):
 v=COPY[section]
 for k in key.split('.'):v=v[k]
 for k,x in values.items():v=v.replace('{'+k+'}',str(x))
 return v
def button(label,kind='',attrs='',disabled=False,icon=None):
 return '<button type="button" class="btn '+kind+'" '+attrs+(' disabled' if disabled else '')+'>'+ (ic(icon) if icon else '')+label+'</button>'
def text_input(label,value='',placeholder='',area=False,attrs='',error='',help=''):
 val=escape(french_text(value),quote=True);ident='f-'+re.sub('[^a-z0-9]+','-',label.lower()).strip('-')
 flags=' data-focus-error aria-invalid="true" aria-describedby="'+ident+'-error"' if error else ''
 common='id="'+ident+'" aria-label="'+escape(label)+'" class="native-text'+(' textarea' if area else '')+(' invalid focus' if error else '')+'" '+attrs+flags
 control='<textarea '+common+' placeholder="'+escape(placeholder)+'">'+val+'</textarea>' if area else '<input '+common+' value="'+val+'" placeholder="'+escape(placeholder)+'">'
 return st('<label class="strong" for="'+ident+'">'+label+'</label>',control,'<p id="'+ident+'-error" class="reason noindent">'+error+'</p>' if error else '',sub(help) if help else '')
def option(label,on=False,name='',value='',radio=False,disabled=False,attrs=''):
 return '<label class="choice nativechoice"><input type="'+('radio' if radio else 'checkbox')+'" name="'+name+'" value="'+escape(value or label,quote=True)+'"'+(' checked' if on else '')+(' disabled' if disabled else '')+' '+attrs+'><span>'+label+'</span></label>'
def frame(index,*body,head='Ma réservation',action=None,secondary=None,navidx=None,back='revenir à Mes réservations',attrs=''):
 content=top(head)+'<main class="wrap" '+attrs+'>'+''.join(body)+'</main>'
 if action:content+=div('actions',action,secondary or '')
 if navidx is not None:content+=nav(navidx)
 content+=android(back)
 add(EXPECTED[index-1]['title'],content,390,'',back)
def notice(title,body='',kind='info',tone='neutral',action=None,detail=''):
 return card(div('inline',span('circle',ic(kind)),h3(title)),txt(body) if body else '',sub(detail) if detail else '',action or '',c=tone) if title else card(div('inline',ic(kind),txt(body)),action or '',c=tone)
def retry(kind='read',label='Réessayer'):
 return button(label,'secondary','data-retry="'+kind+'"')
def dated(t):return div('datecontext',ic('clock'),fine(t))
def catalog_photo(kind='exacte'):
 return div('photo catalogphoto',ic('photo'),span('','Photo du catalogue'),span('imagekind',kind),span('missingcaption','Visuel non disponible'))
def product(name=PRODUCT,branch=WEND):
 return div('mediahead',st(hh(name),sub(branch),fine('Neuf · quantité 1')),catalog_photo())
def branch_card():
 return card(hh(WEND),div('inline',ic('pin'),txt('Pissy · rue du marché · Ouagadougou')),sub('Repère · rue du marché'),div('inline',ic('clock'),txt('Lundi–samedi · 8 h–18 h')),sub('Dimanche · fermé'))
def pay_at_pickup(now=True):
 return card(fine('À payer au retrait'),amount('125 000 F CFA'),sub('Rien à payer maintenant.') if now else '',c='dark')
def pickup_deadline():return st(dated('À retirer avant le '+DEADLINE),sub('La réservation prend fin à cette date.'))
def reservation_body():
 return [badge('À retirer'),product(),pay_at_pickup(),branch_card(),pickup_deadline(),sub('Réservation '+RES+' · créée le 2 décembre à 14 h')]
def offline(when,action=None):
 return notice('Hors connexion','Ces informations sont celles de ta dernière actualisation.','wifi',detail='Dernière actualisation · '+when,action=action)
def history_card(state,reference,ended=None,name=PRODUCT,branch=WEND):
 return card(badge(state),product(name,branch),sub('Réservation '+reference+(' · terminée le '+ended if ended else '')),button('Voir ma réservation','text','data-history-open'))
def active_reservation_card(stale=False):
 return card(badge('À retirer'),product(),row('À payer au retrait','125 000 F CFA'),dated('Avant le '+DEADLINE),sub('Réservation '+RES),button('Voir mon retrait','secondary','data-open-pickup'))
def fee_title(label):
 return label if re.match(r'^frais\b',label,flags=re.I) else 'Frais · '+label
def receipt_finance(fee=False,long_label=False):
 total='130 000 F CFA' if fee else '125 000 F CFA'
 label='Installation et réglage du téléviseur' if long_label else 'Installation'
 fee_line='<div class="fee-line" data-fee-row><span data-fee-label>'+escape(fee_title(label))+'</span><b>5 000 F CFA</b></div>' if fee else row('Frais','0 F CFA')
 return '<section class="card dark paid-total" data-finance-card>'+fine('Payé au comptoir')+amount(total)+(sub('Frais déjà inclus dans ce montant.') if fee else '')+row('Payé en ligne','0 F CFA')+fee_line+row('Reste à payer','0 F CFA')+'</section>'
def receipt_body(fee=False):
 return [badge('Achat vérifié'),heading('Payé en boutique'),product(),receipt_finance(fee),rows([('Produit',PRODUCT),('Variante','43 pouces · Smart TV · Wi-Fi · Full HD · neuf'),('Quantité','1'),('Garantie','12 mois' if fee else '6 mois'),('Boutique',WEND),('Remise','3 décembre à 12 h'),('Reçu',RECEIPT)])]
def public_disclosure():
 return '<section class="card review-disclosure" data-public-disclosure>'+div('inline',ic('info'),h3('Ton avis sera public'))+sub(PUBLIC_COPY)+'</section>'
def score_control(key,label,value=None,frozen=False):
 controls=[]
 for n in range(1,6):
  controls.append('<label class="score-choice"><input type="radio" name="score-'+key+'" value="'+str(n)+'" aria-label="'+escape(label,quote=True)+', '+str(n)+' sur 5"'+(' checked' if value==n else '')+(' disabled' if frozen else '')+'><span>'+str(n)+'</span></label>')
 return '<fieldset class="score-aspect" data-aspect="'+key+'"><legend>'+label+'</legend><div class="score-boxes">'+''.join(controls)+'</div><p class="fine" data-score-summary>'+('Ta note : '+str(value)+' sur 5' if value else 'Choisir de 1 à 5')+'</p></fieldset>'
def review_form(kind='ready'):
 empty=kind=='empty';frozen=kind=='unknown';bad=kind=='refused';offline_=kind=='offline'
 comment='Produit conforme. Appelez-moi au 00 00 00 27.' if bad else '' if empty else COMMENT
 fields=[score_control(k,v,None if empty else SCORES[k],frozen) for k,v in ASPECTS.items()]
 fields += [text_input('Ton commentaire · facultatif',comment,'Raconte ton expérience…',True,attrs='data-review-comment'+(' readonly' if frozen else ''),error=c('receipt','review.phoneRefused') if bad else '')]
 body=[hh(c('receipt','review.title')),sub(c('receipt','review.lead')),*fields,public_disclosure()]
 if frozen:body += [notice('',c('receipt','review.unconfirmed'),'clock')]
 if offline_:body += [txt(c('receipt','review.offline'),'sub')]
 body += [button('Publier mon avis','','data-publish-review',empty or bad or offline_)]
 return '<section class="card review-form" data-review-state="'+kind+'" data-purchase-version="1">'+''.join(body)+'</section>'
def saved_review(hidden=False,response=False):
 body=[hh('Ton avis est enregistré'),sub('Ton avis · 3 décembre à 12:10'),'<article class="card stored-review" data-review-visibility="'+('author-only' if hidden else 'public')+'">'+badge('Achat vérifié')+fine('Décembre 2026')+''.join(row(v,str(SCORES[k])+' / 5') for k,v in ASPECTS.items())+txt(COMMENT)+(card(h3('Réponse de la boutique · 3 décembre à 17:30'),txt(RESPONSE)) if response else '')+'</article>']
 if hidden:body += [notice('',c('receipt','review.hidden'))]
 body += [sub(c('receipt','review.once'))]
 return card(*body)
