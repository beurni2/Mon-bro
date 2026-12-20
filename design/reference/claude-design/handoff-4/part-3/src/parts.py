from ui import *
from typography import french_text
import json
COPY=json.loads((root/'sources/buyer.json').read_text())
EXPECTED=json.loads((root/'sources/expected-states.json').read_text())
FAMILY='Téléviseur 43 pouces'
RREF='RCH7-K4TX'
WEND='Wend Électronique · Pissy'
AWA='Maison Awa · Gounghin'
paths['message']='M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-6 4V5a1 1 0 0 1 1-1Z'
paths['refresh']='M20 8a8 8 0 1 0 .1 8 M20 3v5h-5'

def c(section,key,**values):
 value=COPY[section]
 for k in key.split('.'):value=value[k]
 for k,v in values.items():value=value.replace('{'+k+'}',str(v))
 return value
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
 typ='radio' if radio else 'checkbox'
 return '<label class="choice nativechoice'+(' fixedchoice' if disabled else '')+'"><input type="'+typ+'" name="'+name+'" value="'+escape(value or label,quote=True)+'"'+(' checked' if on else '')+(' disabled' if disabled else '')+' '+attrs+'><span>'+label+'</span></label>'
def frame(index,*body,head='Trouve-moi ça',action=None,secondary=None,back='conserver le brouillon et revenir',navidx=None,attrs=''):
 title=EXPECTED[index-1]['title']
 content=top(head)+'<main class="wrap" '+attrs+'>'+''.join(body)+'</main>'
 if action:content+=div('actions',action,secondary or '')
 if navidx is not None:content+=nav(navidx)
 content+=android(back)
 add(title,content,390,'',back)
def dated(t):return div('datecontext',ic('clock'),fine(t))
def catalog_photo(kind='exacte'):
 return div('photo catalogphoto',ic('photo'),span('','Photo du catalogue'),span('imagekind',kind),span('missingcaption','Visuel non disponible'))
def product(name=FAMILY,kind='représentative',brand=None,change=False):
 return card(badge('Modèle du catalogue' if kind=='exacte' else 'Famille du catalogue'),div('mediahead',st(hh(name),sub(brand or 'Toutes marques')),catalog_photo(kind)),button('Changer de produit','text') if change else '')
def private_budget(edit=False):
 content=text_input('Budget total pour cette quantité','150 000 F CFA',attrs='data-budget inputmode="numeric"') if edit else st(fine('Budget total pour cette quantité'),price('150 000 F CFA'))
 return card(div('inline',ic('lock'),h3('Visible uniquement par toi')),content,sub('Pour 1 article au total.'),sub('Ton budget reste privé.'),c='privatebudget')
def reference_photo():
 return '<div class="referencephoto" data-audience="eligible_merchants">'+div('photo',ic('photo'),span('','Photo de référence · privée'),span('missingcaption','Visuel non disponible'))+'</div>'
def notice(title,body='',kind='info',tone='neutral',action=None):
 return card(div('inline',span('circle',ic(kind)),h3(title)),txt(body) if body else '',action or '',c=tone) if title else card(div('inline',ic(kind),txt(body)),action or '',c=tone)
def retry(kind='read',label='Réessayer'):
 return button(label,'secondary','data-retry="'+kind+'"',icon='refresh')
def countdown(kind,body):
 return '<section class="card neutral" data-countdown="'+kind+'" data-seconds="42">'+div('inline',ic('clock'),'<h3 data-countdown-copy>Trop d’essais. Réessaie dans 00:42.</h3>')+txt(body)+'</section>'
def fixed(label,value):
 return div('fixedvalue',div('spread',h3(label),badge('Fixée par le produit')),div('inline',ic('lock'),txt(value)))
def draft_card():
 return card(badge('Brouillon privé'),hh('Téléviseur 43 pouces · TCL'),sub('Neuf · quantité 1'),div('inline',ic('lock'),h3('Aucune boutique ne voit ce brouillon.')),sub('Conservé sur ce téléphone. La suggestion est suivie séparément.'))
def offer_card(key='hisense43',stale=False):
 his=key=='hisense43';name='Hisense 43″ Smart TV Wi-Fi' if his else 'TCL 43″ Smart TV Wi-Fi';branch=WEND if his else AWA;val='125 000 F CFA' if his else '135 000 F CFA'
 return card(badge('Offre privée'),div('mediahead',st(hh(name),sub(branch)),catalog_photo()),badge('Données du dernier affichage') if stale else '',fine('Total pour 1 article'),price(val),rows([('État','Neuf'),('Garantie','6 mois' if his else '12 mois'),('Frais','0 F CFA'),('Disponibilité','En stock')]),dated('Expire le 4 décembre à 18 h'),button('Voir cette offre','secondary',disabled=stale))
def request_summary(nooffer=False):
 return card(h3('Recherche '+RREF),sub(FAMILY+' · quantité 1'),'' if nooffer else row('Offre','135 000 F CFA'),'' if nooffer else button('Voir l’offre TCL','text'))
