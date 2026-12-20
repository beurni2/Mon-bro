from ui import *
from typography import french_text
import json
COPY=json.loads((root/'sources/buyer.json').read_text())
EXPECTED=json.loads((root/'sources/expected-states.json').read_text())
FAMILY='Téléviseur 43 pouces';FAN='Ventilateur sur pied';RREF='RCH7-K4TX'
WEND='Wend Électronique · Pissy';AWA='Maison Awa · Gounghin'
ZONES=['Gounghin','Pissy','Patte d’Oie'];EXPIRY='9 décembre à 10 h'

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
 cls='native-text'+(' textarea' if area else '')+(' invalid focus' if error else '')
 common='id="'+ident+'" aria-label="'+escape(label)+'" class="'+cls+'" '+attrs+flags
 control='<textarea '+common+' placeholder="'+escape(placeholder)+'">'+val+'</textarea>' if area else '<input '+common+' value="'+val+'" placeholder="'+escape(placeholder)+'">'
 return st('<label class="strong" for="'+ident+'">'+label+'</label>',control,'<p id="'+ident+'-error" class="reason noindent">'+error+'</p>' if error else '',sub(help) if help else '')
def option(label,on=False,name='',value='',radio=False,disabled=False,attrs=''):
 return '<label class="choice nativechoice'+(' fixedchoice' if disabled else '')+'"><input type="'+('radio' if radio else 'checkbox')+'" name="'+name+'" value="'+escape(value or label,quote=True)+'"'+(' checked' if on else '')+(' disabled' if disabled else '')+' '+attrs+'><span>'+label+'</span></label>'
def frame(index,*body,head='Ma recherche',action=None,secondary=None,navidx=1,back='revenir à Recherches',attrs=''):
 content=(top(head) if head else '')+'<main class="wrap" '+attrs+'>'+''.join(body)+'</main>'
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
def product(name=FAMILY,kind='représentative',brand=None,change=False):
 return card(badge('Modèle du catalogue' if kind=='exacte' else 'Famille du catalogue'),div('mediahead',st(hh(name),sub(brand or 'Toutes marques')),catalog_photo(kind)),button('Changer de produit','text','data-change-product') if change else '')
def fixed(label,value):
 return div('fixedvalue',div('spread',h3(label),badge('Fixée par le produit')),div('inline',ic('lock'),txt(value)))
def budget(value='150 000 F CFA',q=1,edit=False,old=None):
 content=text_input('Budget total pour cette quantité',value,attrs='data-budget inputmode="numeric"') if edit else st(fine('Budget total pour cette quantité'),price(value))
 return '<section class="card privatebudget" data-private-budget>'+div('inline',ic('lock'),h3('Visible uniquement par toi'))+(st(fine('Avant'),el('s','oldamount',old)) if old else '')+content+'<p class="sub" data-budget-quantity>Pour '+str(q)+(' article au total.' if q==1 else ' articles au total.')+'</p>'+sub('Ton budget reste privé.')+'</section>'
def reference_photo():
 return '<div class="referencephoto" data-audience="eligible_merchants">'+div('photo',ic('photo'),span('','Photo de référence · privée'),span('missingcaption','Visuel non disponible'))+'</div>'
def refline(version=1):return '<p class="fine reference-line" aria-label="Recherche R C H sept, K quatre T X, version '+str(version)+'">Recherche <span class="nobreak">'+RREF+'</span> · version '+str(version)+'</p>'
def request_head(state='active',version=1,q=1):
 return st(heading(FAMILY),refline(version),sub('Toutes marques · Neuf · quantité '+str(q)),badge(c('mine','states.'+state)))
def zone_summary(added=False):return scope(' · '.join(ZONES+(['Ouaga 2000'] if added else [])))
def offline(body=None,when='2 décembre à 10:20',kind='request-read'):
 return notice('Hors connexion',body or 'Les informations ci-dessous viennent de ta dernière visite.','wifi',detail='Dernière actualisation · '+when,action=retry(kind))
def detail_actions(disabled=False):
 return st(button('Modifier ma recherche','secondary','data-request-action="edit"',disabled),button('Ajouter des zones à cette recherche','secondary','data-request-action="zones"',disabled),button('Prolonger ma recherche','secondary','data-request-action="extend"',disabled),button('Fermer ma recherche','text','data-request-action="close"',disabled))
def offers_section(count=2,archived=False,pending=False):
 if count==0:return notice(c('mine','noAnswerTitle'),c('mine','noAnswerBody',count=3),'clock',detail='Publiée le 2 décembre à 10 h')
 t=c('edit','doneReconfirm',count=count) if pending else c('mine','offersTitle',count=count)
 return '<section class="card" data-offers-section>'+div('inline',ic('tag'),h3(t))+txt(c('mine','offersBody'))+(txt(c('mine','archived')) if archived else '')+dated('Publiée le 2 décembre à 10 h')+button('Comparer les offres','secondary','data-open-offers')+'</section>'
def conversation_card(branch,date=None,closed=False):
 label='Conversation avec '+branch.replace(' · ', ', ')
 if date:label+=', dernier message le '+date
 state=(badge('Conversation fermée') if closed else '')
 tail='Dernier message le '+date if date else 'Aucun message pour le moment'
 return '<button type="button" class="card conversationcard" aria-label="'+escape(label+('. Conversation fermée' if closed else ''),quote=True)+'" data-open-thread>'+div('spread',st(h3(branch),state,sub(tail)),ic('next'))+'</button>'
def conversations():
 return '<section class="stack conversations" aria-label="Conversations" data-conversations-section>'+hh('Conversations')+conversation_card(AWA,'2 décembre à 12:45')+conversation_card(WEND,'2 décembre à 11:05',True)+conversation_card('Boutique A · Gounghin')+'</section>'
def detail_body(state='active',with_conversations=False,archived=False,version=1,q=1,expiry=EXPIRY,disabled=False,pending=False,count=2,history=0):
 previous=[card(hh('Historique'),h3(str(history)+' offres reçues'),button('Voir les offres reçues','secondary'))] if history else []
 return [request_head(state,version,q),budget(q=q),offers_section(count=count,archived=archived,pending=pending),*previous,*( [conversations()] if with_conversations else []),dated('Expire le '+expiry),zone_summary(),detail_actions(disabled)]
def tabs(history=False):
 return '<div class="chips" role="tablist" aria-label="Recherches">'+''.join('<a class="chip'+(' on' if bool(i)==history else '')+'" role="tab" aria-selected="'+str(bool(i)==history).lower()+'" href="./'+('F02-B08-historique.html' if i else 'F01-B08-liste.html')+'">'+(ic('check') if bool(i)==history else '')+text+'</a>' for i,text in enumerate(['En cours','Historique']))+'</div>'
def request_card(title=FAMILY,state='active',q=1,count=2,date='Expire le '+EXPIRY):
 offer=c('mine','offersNone') if count==0 else c('mine','offersOne') if count==1 else c('mine','offers',count=count)
 return '<button type="button" class="card requestcard" data-open-request="'+state+'" aria-label="'+escape('Ouvrir '+title+', '+c('mine','states.'+state),quote=True)+'">'+badge(c('mine','states.'+state))+div('spread',hh(title),ic('next'))+sub('Quantité '+str(q))+h3(offer)+div('rule','')+fine(date)+'</button>'
def draft_card():
 return card(badge('Brouillon privé'),hh(FAN),sub('Quantité 1'),div('inline',ic('lock'),h3('Aucune boutique ne voit ce brouillon.')),sub('Conservé sur ce téléphone. La suggestion est suivie séparément.'))
def fan_description():return card(hh(FAN),row('Marque','Non précisée'),h3('Détails'),txt('Ventilateur sur pied. Référence à identifier.'))
def response_countdown(unknown=False):
 body=c('suggest','view.answerLostBody') if unknown else 'Rien n’a été envoyé.'
 return '<section class="card neutral" data-countdown="suggestion-answer" data-seconds="42">'+div('inline',ic('clock'),'<h3 data-countdown-copy>Trop d’essais. Réessaie dans 00:42.</h3>')+txt(body)+'</section>'
