from frames import *
from accounts import overview
from cases import *
from requests import request_record,consequences,proposed,request_head
SUPPLEMENTS=[]
def ref(title,slug,body,width=1280,active='Litiges',section='Dossiers',role='Administration',when='3 décembre à 11:30'):
 SUPPLEMENTS.append({'title':title,'slug':slug,'body':compose(body,active,section,width,role,when),'width':width,'classes':'desk supportStudio' if width==1280 else 'mobileStudio supportStudio'})
qs=[('Boutiques à examiner',1,True,'Examiner les dossiers'),('Catalogue à compléter',2,False,'Examiner les propositions'),('Dossiers à résoudre',3,True,'Traiter les dossiers d’assistance'),('Demandes signalées',4,True,'Examiner les demandes'),('Avis signalés',0,True,'Examiner les avis'),('Messages signalés',2,True,'Examiner les messages')]
ref('S01 / Bureau / files de Litiges / droits et zéro','S01-bureau-files-droits-zero',[heading('Vue d’ensemble','Vos rôles : Support'),hh('Files de travail'),div('queuegrid',*[card(h3(t),amount(str(n)),txt('Aucun dossier à traiter') if not n else alink(a,kind='text') if allowed else sub('Accès réservé à l’Administration')) for t,n,allowed,a in qs])],active='Marchés',role='Support',when='2 décembre à 10 h')
ref('S04 / Accès introuvable','S04-acces-introuvable',[heading('Compte acheteur'),notice('Accès introuvable',c('support','account.notFound'),'lock'),back('Revenir à la recherche')],section='Comptes acheteurs',when='2 décembre à 10 h')
selected=resolveform().replace('value="reservation_cancelled"','value="reservation_cancelled" checked').replace('aria-disabled="true"','aria-disabled="false"')
# Populate only the selected, reviewable fixture; no decision is sent.
selected=selected.replace('maxlength="1000"></textarea>','maxlength="1000">'+escape(DECIDED)+'</textarea>').replace('maxlength="500"></textarea>','maxlength="500">'+escape(REASON)+'</textarea>')
ref('S04 / Dossier / décision préparée','S04-dossier-decision-preparee',[casehead(),two(record(),[selected,messageform(),noteform(),back()])])
ref('S05 / Demande / aperçu du retrait','S05-demande-apercu-retrait',[request_head('Revoir la modération de la demande','aperçu avant confirmation'),two([request_record(),consequences()],[proposed(),back()])],active='Demandes et offres',when='2 décembre à 10 h')
