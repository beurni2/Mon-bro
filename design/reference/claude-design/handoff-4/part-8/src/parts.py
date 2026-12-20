from ui import *
from itertools import count
from typography import french_text
CONTROL_IDS=count(1)
COPY=json.loads((root/'sources/apps__studio__strings__studio.json').read_text())
SITE=json.loads((root/'sources/apps__site__strings__buyer.json').read_text())
EXPECTED=json.loads((root/'sources/expected-states.json').read_text())
AW='Maison Awa · Gounghin'; WEND='Wend Électronique · Pissy'; CASE='C2XL-9PDF'; ACCOUNT='A8HV-2NZE'; REQUEST='int_tv43_r'
RATINGS=['Respect du prix','Conformité du produit','Disponibilité','Service','Retrait']
STATEMENT='Le produit présenté ne correspond pas à l’offre. Je n’ai pas accepté la remise.'
NOTE='Boutique appelée : le modèle offert n’est plus en rayon.'
MESSAGE='Nous avons demandé des précisions à la boutique. La remise reste suspendue pendant l’examen.'
DECIDED='Le produit ne correspondait pas à l’offre : ta réservation est annulée et l’achat n’a pas été remis.'
REASON='Photo et déclaration concordantes ; la boutique confirme un autre modèle en rayon.'
REVIEW_REASON='L’avis décrit une expérience d’achat sans contenu interdit.'
ABUSIVE='Vos prix sont du vol, vous êtes des escrocs.'
MERCHANT_MESSAGE='Passez directement à la boutique, on s’arrange sans passer par l’application.'
REMOVE_REASON='Signalement reçu. La description promet un produit absent du catalogue.'
DISMISS_REASON='La demande décrit bien un produit du catalogue.'
def c(section,key,**values):
 v=COPY[section]
 for k in key.split('.'):v=v[k]
 for k,x in values.items():v=v.replace('{'+k+'}',str(x))
 return v
def button(label,kind='',attrs='',disabled=False,icon=None):
 return '<button type="button" class="btn '+kind+'" '+attrs+(' disabled' if disabled else '')+'>'+(ic(icon) if icon else '')+label+'</button>'
def alink(label,href='#',kind='secondary',attrs='',icon=None):
 return '<a class="btn '+kind+'" href="'+href+'" '+attrs+'>'+(ic(icon) if icon else '')+label+'</a>'
def input_(label,value='',area=False,attrs='',help='',error='',focus=False):
 id_='input-'+str(next(CONTROL_IDS));typ='textarea' if area else 'input'
 a='id="'+id_+'" class="native-text'+(' textarea' if area else '')+(' invalid' if error else '')+(' focus' if focus else '')+'" '+attrs+(' aria-invalid="true" aria-describedby="'+id_+'-error"' if error else '')
 val=escape(french_text(value),quote=True)
 ctrl='<textarea '+a+'>'+val+'</textarea>' if area else '<input '+a+' value="'+val+'">'
 return st('<label for="'+id_+'" class="strong">'+label+'</label>',ctrl,txt(error,'reason noindent') if error else '',sub(help) if help else '')
def select_(label,options,selected=0,attrs=''):
 id_='select-'+str(next(CONTROL_IDS))
 return st('<label class="strong" for="'+id_+'">'+label+'</label>','<select id="'+id_+'" class="native-text native-select" '+attrs+'>'+''.join('<option'+(' selected' if i==selected else '')+'>'+x+'</option>' for i,x in enumerate(options))+'</select>')
def choice_(label,help='',checked=False,name='outcome',value='',attrs=''):
 return '<label class="choice nativechoice"><input type="radio" name="'+name+'" value="'+escape(value or label,quote=True)+'"'+(' checked' if checked else '')+' '+attrs+'><span>'+h3(label)+(sub(help) if help else '')+'</span></label>'
def form_(key,*content):return '<form class="stack" data-local-form="'+key+'">'+''.join(content)+'</form>'
def notice(title,body='',icon='info',tone='neutral',action=''):
 return card(div('inline',span('circle',ic(icon)),h3(title)),txt(body) if body else '',action,c=tone)
def two(left,right):return '<div class="recordgrid"><section class="stack record-column" aria-label="Le dossier">'+''.join(left)+'</section><aside class="stack actions-column" aria-label="Actions du dossier">'+''.join(right)+'</aside></div>'
def audit(reason,when='2 décembre à 10:15',title='Action enregistrée'):
 return card(hh(title),h3('Ben · '+when),txt('Motif · '+reason),c='audit')
def rail(active,role='Administration'):
 names=['Marchés','Catalogue','Boutiques','Demandes et offres','Finances','Litiges','Paramètres'];icons=['pin','list','shop','tag','receipt','file','gear']
 return '<nav class="rail" aria-label="Navigation Studio">'+word(True)+span('smalltitle','Founder Studio')+''.join(alink(n,kind='railitem'+(' on' if n==active else ''),icon=k,attrs='aria-current="page"' if n==active else '') for n,k in zip(names,icons) if role!='Support' or n in ['Marchés','Demandes et offres','Litiges'])+spacer()+fine('Ben · '+role)+'</nav>'
def sectionnav(active,mobile=False):
 opts=['Comptes acheteurs','Dossiers','Avis signalés','Messages signalés']
 if mobile:return select_('Rubriques de Litiges',opts,opts.index(active))
 return '<nav class="sectionnav" aria-label="Rubriques de Litiges">'+''.join(alink(n,kind='text'+(' selected' if n==active else ''),attrs='aria-current="page"' if n==active else '') for n in opts)+'</nav>'
def compose(body,active='Litiges',section='Dossiers',width=1280,role='Administration',when='2 décembre à 10 h'):
 context=div('spread pagecontext',sub('Founder Studio · '+active),div('chips',badge('dev'),badge('Accès '+role)))
 inner=context+''.join(body)+fine('Dernière actualisation · '+when)
 if width<960:
  return div('top',word(),button('Menu','secondary','data-menu aria-expanded="false"'))+div('mobile-menu','')+'<main class="wrap">'+context+(sectionnav(section,True) if active=='Litiges' else '')+''.join(body)+fine('Dernière actualisation · '+when)+fine('Ben · '+role)+'</main>'
 return '<div class="studio studio1">'+rail(active,role)+'<main class="studioContent">'+context+(sectionnav(section) if active=='Litiges' else '')+''.join(body)+fine('Dernière actualisation · '+when)+'</main></div>'
def frame(n,*body,active='Litiges',section='Dossiers',role='Administration',when='2 décembre à 10 h',width=None):
 t=EXPECTED[n-1]['title'];w=width or (320 if t.endswith('/ 320') else 390 if t.endswith('/ 390') or t.endswith('/ 200 %') or t.startswith('W03') else 1280)
 cls=('desk supportStudio' if w==1280 else 'mobileStudio supportStudio')+(' zoom' if t.endswith('/ 200 %') else '')
 add(t,compose(body,active,section,w,role,when),w,cls)
def catalog_photo(kind='représentative'):
 return div('photo catalogphoto',ic('photo'),span('','Photo du catalogue'),span('imagekind',kind),span('missingcaption','Visuel non disponible'))
def product(label='Smart TV 43 pouces',kind='représentative',detail='Toutes marques · Neuf · quantité 1'):
 return div('mediahead',st(hh(label),sub(detail)),catalog_photo(kind))
def evidence_link(until='3 décembre à 12:30'):
 return card(hh('Preuves'),div('evidence',ic('photo'),h3('Photo de preuve · visuel non disponible')),alink('Photo 1',kind='text',attrs='target="_blank" rel="noopener" aria-label="Photo 1, s’ouvre dans un nouvel onglet"',icon='photo'),sub('Lien valable jusqu’au '+until),sub(c('cases','case.evidenceHelp')))
def copyref(ref=ACCOUNT):return button('Copier','text','data-copy="'+ref+'" aria-label="Copier la référence '+ref+'"',icon='copy')
def masked_account(ref=ACCOUNT,suffix='02'):
 return card(hh('Compte'),div('row',span('','Référence'),div('inline',h3(ref),copyref(ref))),row('Téléphone','+226 •• •• •• '+suffix),notice('Compte masqué',c('cases','case.accountNote'),'lock'))
def back(label='Revenir à la file'):return alink(label,kind='text')
def statusfilters(options,selected=0,label='Filtrer par état'):
 return st(h3(label),div('filterline',*[button(x,'secondary'+(' selected' if i==selected else ''),'aria-pressed="'+str(i==selected).lower()+'" data-filter') for i,x in enumerate(options)]))
def review_content(second=False):
 vals=[4,5,3,4,5] if second else [5,5,4,5,4]
 return st(badge('Achat vérifié'),h3('Octobre 2026' if second else 'Novembre 2026'),rows([(k,str(v)+' / 5') for k,v in zip(RATINGS,vals)]),txt('Produit conforme, retrait bien organisé.') if not second else '',st(h3('Réponse de la boutique'),txt('Merci pour votre retour.')) if not second else '')
