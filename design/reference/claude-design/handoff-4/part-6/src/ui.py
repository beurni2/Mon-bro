from common import *
frames=[]
def add(title,content,width=390,classes='',back=''):
    frames.append({'title':title,'body':content,'width':width,'classes':classes,'back':back})
def spacer():return div('spacer','')
def labelled(name,value,style='',help='',icon=None):
    return st(h3(name),field(value,style,icon),sub(help) if help else '')
def status(t,b,ref='',action='',kind='info',tone='neutral'):
    return panel(t,b,ref,action,kind,tone)
def flowdock(primary,secondary=None):return div('actions',btn(primary),btn(secondary,'text') if secondary else '')
def android(t):return div('backnote',ic('back'),fine('Retour Android · '+t))
def screen(title,*body,action=None,secondary=None,pro=False,branch='Maison Awa',zone='Gounghin',navidx=None,back='écran précédent',cls=''):
    head=prohead(branch,zone) if pro else top(title)
    foot=flowdock(action,secondary) if action else ''
    return head+wrap(*body)+foot+(nav(navidx,pro) if navidx is not None else '')+android(back)
def mb(title,*body,**kwargs):
    family=title.split(' / ')[0]
    heading_title={'B02':'Connexion','B03':'Préférences','B29':'Mes préférences'}.get(family,family)
    add(title,screen(heading_title,*body,**kwargs),back=kwargs.get('back','écran précédent'))
def step(n,total):return fine('Étape '+str(n)+' sur '+str(total))
def entryphone():return labelled('Indicatif du pays et numéro',span('country','+226 · Burkina Faso')+span('phonevalue','00 00 00 27'),'focus','Numéro fictif pour cette maquette.')
def codefield(error=False,partial=False):
    return st(h3('Code à six chiffres'),digits('––––––' if partial else '••••••','invalid' if error else 'focus'),txt('Le code est incorrect ou expiré. Demande un nouveau code ou réessaie.','reason') if error else sub('Tu peux coller les six chiffres en une fois.'))
def otp_body(error=False,timer=False):
    return [heading('Entre ton code','Code envoyé au +226 •• •• •• 27'),codefield(error),link('Modifier mon numéro',None),btn('Renvoyer dans 00:42','secondary disabled','clock') if timer else btn('Renvoyer le code','secondary'),link('Besoin d’aide ?',None)]
def zonecontrols(empty=False):
    return st(fine('Ville · Ouagadougou'),field('Rechercher une zone',icon='search'),
      *(choice(z,not empty and j<3) for j,z in enumerate(['Gounghin','Pissy','Patte d’Oie','Ouaga 2000'])),
      txt('Choisis au moins une zone pour continuer.','reason') if empty else sub('3 zones sélectionnées'))
def profile():return st(labelled('Prénom','Ben'),labelled('Ville','Ouagadougou',icon='pin'))
def context():return sub('Maison Awa · Gounghin')
def branchaction(text,disabled=False):return st(context(),btn(text,'disabled' if disabled else ''))
def review_fields():return st(labelled('Adresse de retrait','Gounghin · Ouagadougou'),labelled('Pièce demandée','Photo de la façade à remplacer','invalid','Ajoutez une photo lisible de la façade.'))
def approval(approved='Approuvée',cap='En attente',detail='Les vérifications pour les Plans d’offre continuent.'):
    return st(status('Vérification de la boutique · '+approved,'La boutique peut exercer les activités indiquées dans votre dossier.','Dossier · Maison Awa · Gounghin',kind='check' if approved=='Approuvée' else 'info',tone='confirmed' if approved=='Approuvée' else 'neutral'),
      status('Plans d’offre · '+cap,detail,kind='clock'))
def authorizations(items):
    return card(hh('Vos activités autorisées'),*(div('capability',ic('check'),txt(x)) for x in items))
def proposal_product():
    return st(h3('Riz parfumé'),sub('Marque du Marché · sac de 25 kg'))
def stockrows():
    return rows([('Stock physique','50'),('Réservations ordinaires','5'),('Alloué au Plan d’offre','30'),('Stock libre','15',True)])
