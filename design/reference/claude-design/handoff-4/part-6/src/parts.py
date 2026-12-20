from ui import *
from typography import french_text
COPY=json.loads((root/'sources/apps__mobile__strings__pro.json').read_text())
EXPECTED=json.loads((root/'sources/expected-states.json').read_text())
BRANCH='Maison Awa · Gounghin';REQUEST='RCH7-K4TX';RES='R-3218';REQ='Téléviseur 43 pouces';OFFER_END='4 décembre à 18 h'
PRODUCTS={'tcl':('TCL 43″ Smart TV Wi-Fi','43 pouces · Smart TV · Wi-Fi'),'hisense':('Hisense 43″ Smart TV Wi-Fi','43 pouces · Smart TV · Wi-Fi'),'family':('Téléviseur 43 pouces','Toutes marques'),'polo':('Polo en coton','Taille M · coton'),'polo-l':('Polo en coton','Taille L · coton'),'polo-s':('Polo en coton','Taille S · coton'),'rice':('Riz parfumé · Marque du Marché','Sac de 25 kg'),'fan':('Ventilateur sur pied 16 pouces','16 pouces')}

def c(section,key,**values):
 v=COPY[section]
 for k in key.split('.'):v=v[k]
 for k,x in values.items():v=v.replace('{'+k+'}',str(x))
 return v

def button(label,kind='',attrs='',disabled=False,icon=None):
 return '<button type="button" class="btn '+kind+'" '+attrs+(' disabled' if disabled else '')+'>'+ (ic(icon) if icon else '')+label+'</button>'
def text_input(label,value='',placeholder='',area=False,attrs='',error='',help='',focus=False):
 val=escape(french_text(value),quote=True);ident='f-'+re.sub('[^a-z0-9]+','-',label.lower()).strip('-')
 flags=' aria-invalid="true" aria-describedby="'+ident+'-error"' if error else ''
 common='id="'+ident+'" aria-label="'+escape(label)+'" class="native-text'+(' textarea' if area else '')+(' invalid' if error else '')+(' focus' if focus else '')+'" '+attrs+flags
 control='<textarea '+common+' placeholder="'+escape(placeholder)+'">'+val+'</textarea>' if area else '<input '+common+' value="'+val+'" placeholder="'+escape(placeholder)+'">'
 return st('<label class="strong" for="'+ident+'">'+label+'</label>',control,'<p id="'+ident+'-error" class="reason noindent">'+error+'</p>' if error else '',sub(help) if help else '')
def option(label,on=False,name='',value='',radio=False,disabled=False,attrs=''):
 return '<label class="choice nativechoice"><input type="'+('radio' if radio else 'checkbox')+'" name="'+name+'" value="'+escape(value or label,quote=True)+'"'+(' checked' if on else '')+(' disabled' if disabled else '')+' '+attrs+'><span>'+label+'</span></label>'
def notice(title,body='',kind='info',tone='neutral',action=None,detail=''):
 if not title:return card(div('inline',ic(kind),txt(body)),sub(detail) if detail else '',action or '',c=tone)
 return card(div('inline',span('circle',ic(kind)),h3(title)),txt(body) if body else '',sub(detail) if detail else '',action or '',c=tone)
def retry(kind='read',label='Réessayer'):
 return button(label,'secondary','data-retry="'+kind+'"')
def dated(t):return div('datecontext',ic('clock'),fine(t))
def offline(when):return notice('Hors connexion','Ces informations datent de votre dernière connexion.','wifi',detail='Dernière actualisation · '+when,action=retry())
def catalog_photo(kind='exacte'):
 return div('photo catalogphoto',ic('photo'),span('','Photo du catalogue'),span('imagekind',kind),span('missingcaption','Visuel non disponible'))
def product(key='tcl'):
 name,variant=PRODUCTS[key]
 return div('mediahead',st(hh(name.replace('Wi-Fi','<span class="nobreak">Wi-Fi</span>')),sub(variant)),catalog_photo('représentative' if key=='family' else 'exacte'))
def role_nav(active):
 return div('nav',*[div('navitem'+(' on' if i==active else ''),ic(icon),label) for i,(label,icon) in enumerate([('Accueil','home'),('Ventes','bag'),('Boutique','shop')])])
def frame(index,*body,action=None,secondary=None,role='Responsable',navidx=4,back='revenir à Boutique',branch='Maison Awa',zone='Gounghin',attrs='',caption=''):
 title=EXPECTED[index-1]['title'];content=prohead(branch,zone)+'<main class="wrap" '+attrs+'>'+ (badge('Rôle · '+role) if role else '')+''.join(body)+'</main>'
 if action: content+=div('actions',fine(branch+' · '+zone) if zone not in ['Aucune boutique','Première boutique'] else '', action if action.startswith('<') else button(action), secondary if secondary and secondary.startswith('<') else button(secondary,'text') if secondary else '')
 if navidx is not None: content+=role_nav({0:0,3:1,4:2}.get(navidx,navidx)) if role=='Caisse' else nav(navidx,True)
 content+=android(back)
 if caption:content+=div('export-caption',fine(title),fine(caption))
 add(title,content,390,'',back)
def request_summary():
 return card(product('family'),sub('Recherche '+REQUEST+' · version 1'),rows([('Quantité','1'),('État','Neuf'),('Exigences','Smart TV · obligatoire<br>Wi-Fi · obligatoire'),('Résolution · préférence','Je ne sais pas'),('Garantie minimale','Non précisée'),('Alternatives','Avec accord avant réservation')]),dated('Expire le 9 décembre à 10 h'))
def matched():return card(badge('Votre produit correspondant'),product(),row('État','Neuf'),row('Inscription','Active'),row('Disponibilité','Disponible'))
def offer(status='Offre privée',key='tcl',amount_='135 000 F CFA'):
 return card(badge(status),product(key),sub(BRANCH),rows([('Quantité proposée','1'),('État','Neuf'),('Prix unitaire',amount_),('Frais obligatoires','0 F CFA'),('Total pour 1 article',amount_,True),('Garantie','12 mois'),('Validité',OFFER_END)]))
def request_card(status='Offre envoyée',key='tcl'):
 return card(badge(status),sub('Recherche '+REQUEST),hh(REQ),rows([('Quantité','1'),('État','Neuf'),('Exigences','43 pouces · Smart TV · Wi-Fi')]),dated('Expire le 9 décembre à 10 h'),badge('Votre produit correspondant'),product(key),button('Voir cette demande','secondary','data-open-request'))
def message(author,body,time,own=False,report=False):
 return div('bubble'+(' own' if own else ''),fine(author),txt(body),sub('2 décembre à '+time),button('Signaler ce message','text','data-report-open') if report else '')
def thread_header(with_offer=True):
 return card(hh('Recherche '+REQUEST),sub(REQ+' · quantité 1'),rows([('Votre offre TCL 43″ Smart TV Wi-Fi','135 000 F CFA'),('Garantie','12 mois')]) if with_offer else '')
def conversation_messages(preoffer=False,report=False):
 if preoffer:return [message('Votre boutique · Gounghin','Bonjour, nous avons ce téléviseur en stock à Gounghin. Souhaitez-vous une offre ?','11:15',True),message('Acheteur · '+REQUEST,'Oui, avec une garantie si possible.','11:20',report=report)]
 return [message('Acheteur · '+REQUEST,'La garantie de 12 mois figure-t-elle sur le reçu ?','12:40',report=report),message('Votre boutique · Gounghin','Oui, la garantie de 12 mois sera indiquée sur votre reçu.','12:45',True)]
def proposal_product():return card(product('polo-l'),rows([('Catégorie','Vêtements · Polos'),('Taille','L'),('Matière','Coton'),('État proposé','Neuf'),('Conditionnement','À l’unité'),('Inscription','Non enregistré')]),sub(BRANCH))
def proposal_dates(answer=True):return st(dated('Proposition envoyée · 2 décembre à 09:05'),dated('Réponse · 2 décembre à 11 h') if answer else sub('Réponse · En attente'))
def proposal_exchange(pending=False):
 return st(hh('Échanges avec l’équipe catalogue'),card(fine('Équipe catalogue · 2 décembre à 09:15'),txt('Pouvez-vous confirmer la taille et la matière ?')),card(fine('Votre réponse · 2 décembre à 09:20'),txt('Il s’agit de la taille L, en coton.')),
 sub(c('proposals','consentGiven')) if pending else '')
def stock_counts(short=False):
 return card(rows([('Stock physique','3' if short else '50'),('Réservations ordinaires','5'),('Alloué au Plan d’offre','0' if short else '30')]),div('row critical-count',span('','Manquant pour les réservations'),'<b>2</b>') if short else '',row('Stock libre','0' if short else '15',True))
def stock_product(key='family',condition='Neuf'):
 return card(h3(PRODUCTS[key][0]),sub('État · '+condition),sub(BRANCH))
def movement(label,units,when,who='Mon Bro',detail=''):
 return div('movement',div('spread',h3(label),fine(units)),sub(who+' · '+when),sub(detail) if detail else '')
def stock_movements(short=False):
 if short:return card(hh('Mouvements du stock'),movement('Écart','−4 unités','2 décembre à 09:20','Membre de la boutique','Motif · Casse au déchargement'),movement('Réservation d’un acheteur','5 unités réservées','1 décembre à 18:20'),movement('Comptage initial','7 unités','1 décembre à 17:30','Membre de la boutique','Motif · Inventaire de départ'))
 return card(hh('Mouvements du stock'),movement('Écart','−2 unités','2 décembre à 09:05','Membre de la boutique','Motif · Casse au déchargement'),movement('Réservation libérée','2 unités libérées','2 décembre à 07:50'),movement('Réservation d’un acheteur','2 unités réservées','1 décembre à 18:20'),movement('Comptage','+2 unités','1 décembre à 17:30','Membre de la boutique','Motif · Inventaire de contrôle'),movement('Retrait d’un acheteur','2 unités remises','1 décembre à 16:45'))
def stock_line(key,condition,physical,free,short=False):
 return '<button type="button" class="card stockline'+(' short' if short else '')+'" data-open-stock-history="'+key+'" aria-label="Historique de '+escape(PRODUCTS[key][0],quote=True)+', '+condition+'">'+div('spread',h3(PRODUCTS[key][0]),ic('next'))+sub(condition+' · Stock physique · '+str(physical)+' · Stock libre · '+str(free)+(' · Manquant · 2' if short else ''))+'</button>'
HELD='Un dossier d’assistance est ouvert : cette réservation ne peut pas être remise avant sa décision.'
def reservation(state='Réservée',key='polo',ref=RES,held=False,short=False,deadline=True,amount_='2 500 F CFA'):
 return card(badge(state),h3(PRODUCTS[key][0]),sub(PRODUCTS[key][1]+' · Neuf · quantité 1'),sub('Réservation '+ref),row('À encaisser au comptoir' if state in ['Réservée','À remettre'] else 'Montant prévu',amount_),dated('Échéance · '+('2 décembre à 10 h' if state=='Expirée' else '3 décembre à 18 h' if short else '3 décembre à 14 h')) if deadline and not held else '',notice('Remise suspendue',HELD,'lock') if held else '',txt('Écart de stock : le stock compté ne couvre pas cette réservation.','reason noindent') if short else '',button('Ouvrir cette réservation','text','data-open-reservation'))
def order_facts():return card(hh('Réservation '+RES),txt('Polo en coton · taille M · coton · Neuf · quantité 1'),sub(BRANCH),row('À encaisser au comptoir','2 500 F CFA'),row('Déjà payé en ligne','0 F CFA'))
def receipt():return card(badge('Remise confirmée'),hh('Reçu A-3218'),txt('Polo en coton · Taille M · coton · Neuf · quantité 1'),rows([('Réservation',RES),('Encaissé au comptoir','2 500 F CFA'),('Payé en ligne','0 F CFA'),('Remis le','2 décembre à 14:10'),('Enregistré par','Salif · Caisse'),('Boutique',BRANCH)]))
def counter_form(limited=False):
 return st(text_input('Code présenté par le client','','',attrs='inputmode="numeric" maxlength="6" autocomplete="off" data-pickup-code'+(' disabled' if limited else ''),help='Saisissez ou collez le code en une seule fois.'),text_input('Numéro du reçu de la boutique','A-3218',attrs='data-receipt-number'),option('J’ai encaissé 2 500 F CFA et je remets le produit au client.',limited,name='ack',attrs='data-cash-ack'),note('Une fois la remise confirmée, le code est utilisé.'))
def business_empty(local=False):return notice('Aucune boutique créée' if local else 'Aucune entreprise créée','Votre entreprise est enregistrée sur ce téléphone. Ajoutez votre première boutique pour créer le dossier.' if local else 'Commencez par votre entreprise, puis ajoutez votre première boutique.','shop',detail='Entreprise · Maison Awa' if local else '')
