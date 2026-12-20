from ui import *
from typography import french_text
from itertools import count
CONTROL_IDS=count(1)
COPY=json.loads((root/'sources/apps__studio__strings__studio.json').read_text())
EXPECTED=json.loads((root/'sources/expected-states.json').read_text())
PROPOSAL='cpr_telesahel_43ts';SUGGESTION='csg_telesahel_43ts';VARIANT='var_telesahel_43ts';ECRANOR='var_ecranor_43ex1';FAMILY='prd_smart_tv_43';CATEGORY='cat_televiseurs';IMAGE='img_telesahel_43ts';REPLACEMENT='img_smart_tv_43';AW='Maison Awa · Gounghin';TV='Télésahel 43TS · 43 pouces';ASK='Le Wi-Fi est-il intégré au téléviseur ? Ajoutez une photo de l’étiquette si possible.';ANSWER='Oui, le Wi-Fi est intégré. Photo de l’étiquette ajoutée.';MOTIVE='Vérifier la fiche du fabricant.';SERVER='2 décembre à 11 h'
SUPPLEMENTS=[]

def c(section,key,**values):
 v=COPY[section]
 for k in key.split('.'):v=v[k]
 for k,x in values.items():v=v.replace('{'+k+'}',str(x))
 return v

def button(label,kind='',attrs='',disabled=False,icon=None):return '<button type="button" class="btn '+kind+'" '+attrs+(' disabled' if disabled else '')+'>'+(ic(icon) if icon else '')+label+'</button>'
def actionlink(label,attrs='',external=False):return '<a class="btn secondary" href="#" '+attrs+(' target="_blank" rel="noopener"' if external else '')+'>'+label+(span('fine','(nouvelle fenêtre)') if external else '')+'</a>'
def text_input(label,value='',placeholder='',area=False,attrs='',error='',help='',fixed=False,focus=False):
 ident='f-'+re.sub('[^a-z0-9]+','-',label.lower()).strip('-')+'-'+str(next(CONTROL_IDS))
 flags=(' aria-invalid="true" aria-describedby="'+ident+'-error"' if error else '')+(' readonly' if fixed else '')
 common='id="'+ident+'" aria-label="'+escape(label,quote=True)+'" class="native-text'+(' textarea' if area else '')+(' invalid' if error else '')+(' focus' if focus else '')+'" '+attrs+flags
 val=escape(french_text(value),quote=True)
 control='<textarea '+common+' placeholder="'+escape(placeholder)+'">'+val+'</textarea>' if area else '<input '+common+' value="'+val+'" placeholder="'+escape(placeholder)+'">'
 return st('<label class="strong" for="'+ident+'">'+label+'</label>',control,'<p id="'+ident+'-error" class="reason noindent">'+error+'</p>' if error else '',sub(help) if help else '',div('inline fixed-caption',ic('lock'),fine('Fixé par la version publiée')) if fixed else '')
def select_field(label,values,selected=0,attrs='',fixed=False,error=''):
 return st(h3(label),'<select class="native-text native-select'+(' invalid' if error else '')+'" aria-label="'+escape(label)+'" '+attrs+(' disabled' if fixed else '')+'>'+''.join('<option'+(' selected' if i==selected else '')+'>'+escape(v)+'</option>' for i,v in enumerate(values))+'</select>',txt(error,'reason noindent') if error else '',div('inline fixed-caption',ic('lock'),fine('Fixé par la version publiée')) if fixed else '')
def option(label,on=False,name='',value='',radio=False,disabled=False,attrs=''):
 return '<label class="choice nativechoice"><input type="'+('radio' if radio else 'checkbox')+'" name="'+name+'" value="'+escape(value or label,quote=True)+'"'+(' checked' if on else '')+(' disabled' if disabled else '')+' '+attrs+'><span>'+label+'</span></label>'
def notice(title,body='',kind='info',tone='neutral',action=None,detail=''):
 return card(div('inline',span('circle',ic(kind)),h3(title)),txt(body) if body else '',sub(detail) if detail else '',action or '',c=tone)
def audit(reason=MOTIVE,when='2 décembre à 08:40',heading_='Action enregistrée'):return card(h3(heading_),sub('Ben · '+when),txt('Motif · '+reason),c='audit')
def retry(kind='read',label='Actualiser'):return button(label,'secondary','data-retry="'+kind+'"')
def two(left,right):return div('recordgrid',st(*left),st(*right))
def equal(left,right):return div('equalgrid',st(*left),st(*right))
def fields(*items):return div('fieldpair',*items)
def snapshot():return notice('Références conservées',c('photos','revoke.kept'),'lock')
def rail():
 names=['Marchés','Catalogue','Boutiques','Demandes et offres','Finances','Litiges','Paramètres'];icons=['pin','list','shop','tag','receipt','file','gear']
 return div('rail',word(True),span('smalltitle','Founder Studio'),*[div('railitem'+(' on' if n=='Catalogue' else ''),ic(k),n) for n,k in zip(names,icons)],spacer(),fine('Ben · Administration'))
SECTIONS=['Propositions','Familles et variantes','Schémas de catégorie','Types de boutique','Photothèque']
def section_nav(selected,mobile=False):
 if mobile:return select_field('Pages du catalogue',SECTIONS,SECTIONS.index(selected))
 return div('sectionnav',*[button(n,'text'+(' selected' if n==selected else ''),'aria-current="page"' if n==selected else '') for n in SECTIONS])
def composition(title,body,section='Propositions',mobile=False,attrs=''):
 inside=div('spread pagecontext',sub('Founder Studio · Catalogue'),div('inline',badge('dev'),badge('Accès Administration')))+section_nav(section,mobile)+''.join(body)+fine('Dernière actualisation · '+SERVER)
 if mobile:return div('top',word(),button('Menu','secondary','data-open-menu aria-expanded="false"'))+div('mobile-menu','',)+'<main class="wrap" '+attrs+'>'+inside+fine('Ben · Administration')+'</main>'
 return '<div class="studio studio1">'+rail()+'<main class="studioContent" '+attrs+'>'+inside+'</main></div>'
def frame(index,*body,section='Propositions',attrs=''):
 title=EXPECTED[index-1]['title'];add(title,composition(title,body,section,attrs=attrs),1280,'desk catalogStudio')
def reference(title,slug,*body,section='Propositions',width=390,attrs=''):
 SUPPLEMENTS.append({'title':title,'slug':slug,'body':composition(title,body,section,mobile=width==390,attrs=attrs),'width':width,'classes':'mobileStudio' if width==390 else 'desk catalogStudio'})
def catalog_photo(kind='exacte',extra=''):
 return div('photo catalogphoto '+extra,ic('photo'),span('','Photo du catalogue'),span('imagekind',kind),span('missingcaption','Visuel non disponible'))
def product(label=TV,kind='exacte',detail='Télésahel · 43 pouces · Wi-Fi intégré'):
 return div('mediahead',st(hh(label),sub(detail)),catalog_photo(kind))
def proposal_description(corrected=True):
 return card(hh('Description de la boutique'),h3('Télésahel 43TS · Smart TV 43 pouces'),txt('Écran 43 pouces · Wi-Fi intégré Oui' if corrected else 'Écran 43 pouces'),rows([('Catégorie','Téléviseurs'),('Marque','Télésahel'),('Référence fabricant','43TS'),('Conditionnement','À l’unité'),('État vendu','Neuf')]),sub('Telle qu’envoyée · Smart TV 43 pouces · Écran 43 pouces') if corrected else '')
def evidence():return card(h3('Photo de référence · preuve privée'),div('evidence',ic('photo'),h3('Photo du produit'),sub('Accès limité au dossier')),sub('Les photos restent une preuve privée : aucune ne devient une image du catalogue.'))
def consent(given=True):return notice('Consentement',c('catalog','proposal.consent') if given else c('catalog','proposal.noConsent'),'check' if given else 'info',detail='Consentement donné le 1er décembre à 15 h' if given else '')
def exchange_card(title,message,note='',corrected=False):
 return '<details class="exchange" open><summary>'+escape(title)+'</summary><div class="exchangebody">'+txt(message)+(card(div('inline',ic('lock'),h3('Note interne · jamais lue par la boutique')),txt(note),c='internal') if note else '')+(st(h3('Description corrigée'),txt('Télésahel 43TS · Smart TV 43 pouces · Écran 43 pouces · Wi-Fi intégré Oui')) if corrected else '')+'</div></details>'
def shop_exchanges(answer=True):return st(hh('Échanges avec la boutique'),exchange_card('Demande de Ben · 1er décembre à 17 h',ASK,MOTIVE),exchange_card('Réponse de la boutique · 1er décembre à 18:30',ANSWER,corrected=True) if answer else '')
def grouped(buyer=True):return card(hh('Dossiers regroupés'),h3('Suggestion acheteur · '+SUGGESTION if buyer else 'Boutique · '+AW),button('Examiner la suggestion' if buyer else 'Examiner la proposition','text','data-open-group'),sub(c('catalog','proposal.groupNote')))
def decision_controls(missing_version=False):
 return card(hh('Poursuivre la revue'),st(txt(c('catalog','proposal.noVersion')),retry('proposal-read')) if missing_version else st(actionlink('Préparer une nouvelle variante','data-open-editor',True),button('Rattacher à une entrée','secondary'),button('Demander des informations','secondary'),button('Refuser avec un motif','text')),sub(c('catalog','proposal.decideNote')))
def shop_heading(title='Examiner la proposition',status_='En revue',version='3'):return st(heading(title,PROPOSAL+' · '+AW),div('chips',badge(status_),badge('Version '+version) if version else ''))
def published_entry(label=TV,id_=VARIANT,kind='Variante exacte',version=1,select=False,on=False,name='entry',attrs=''):
 return card(badge(kind),h3(label),fine('Identifiant stable : '+id_),sub('Version publiée '+str(version)),option(label,on,name=name,value=id_,radio=True,attrs=attrs) if select else '')
def prepare_block():return card(hh('Préparer la variante'),txt('Préparez et publiez la variante dans l’éditeur, puis revenez à cette proposition pour l’approuver.'),sub('La photo de référence de la boutique ne devient jamais l’image de la variante.'),actionlink('Préparer la variante','data-open-editor',True))
def approval_choose(prepared=False,refused=False,selected=False):
 return card(hh('Variante préparée dans l’éditeur' if prepared else 'Variante préparée pour cette proposition'),text_input('Chercher une variante publiée','Télésahel 43',attrs='data-variant-search'),button('Chercher','secondary'),txt(c('catalog','match.entryRefused'),'reason noindent') if refused else '',published_entry(select=True,on=selected,attrs='data-entry-choice') if not refused else published_entry('Écranor 43EX1 · 43 pouces',ECRANOR,select=True,attrs='data-entry-choice'),row('Famille','Smart TV 43 pouces') if prepared else '',option('Même identité et même état que la proposition',False,attrs='data-as-described'),sub(c('catalog','match.asDescribedHelp')),c='invalid' if refused else '')
def approval_note(value='',disabled=False):return card(hh('Note d’approbation'),text_input('Motif',value,area=True,attrs='data-decision-note',help=c('catalog','form.noteHelp')),sub(c('catalog','match.consent',shop=AW)),row('État après confirmation','Ajoutée au catalogue'),button('Confirmer l’approbation',attrs='data-submit="approval"',disabled=disabled),button('Revenir à la proposition','text'))
def buyer_description():return card(hh('Description de l’acheteur'),h3('Télévision Télésahel 43 pouces'),rows([('Marque','Télésahel'),('Catégorie','Téléviseurs')]),h3('Précisions'),txt('Avec le Wi-Fi, vue chez un voisin.'),sub('Reçue le 1er décembre à 19 h'))
def buyer_exchanges():return st(hh('Échanges avec l’acheteur'),card(fine('Demande de Ben · 2 décembre à 7 h'),txt('Connais-tu la référence du modèle, écrite au dos ?')),card(fine('Réponse de l’acheteur · 2 décembre à 07:30'),txt('C’est le 43TS.')))
def buyer_heading(title='Examiner la suggestion'):return heading(title,SUGGESTION+' · Suggestion acheteur')
def buyer_note():return notice('Suggestion acheteur',c('catalog','suggestion.anonymous'),'lock')
def motif(label='Motif',value=MOTIVE,help_='',attrs=''):return text_input(label,value,area=True,attrs=attrs,help=help_)
