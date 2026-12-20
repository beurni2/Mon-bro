from parts import *

def request_record(state='En cours'):
 return card(hh('Demande '+REQUEST),product(),sub('Acheteur · '+ACCOUNT),txt('Exigences obligatoires : 43 pouces · Wi-Fi'),sub('Gounghin · Pissy · Patte d’Oie · Fin le 9 décembre à 10 h'),rows([('Résolution · préférence','Full HD'),('Garantie minimale','Obligatoire'),('Alternatives','Uniquement ce produit')]),h3('Description de l’acheteur'),txt('Le modèle 43 pouces de la marque Écranor, garanti cinq ans.'),sub('Publiée le 2 décembre à 8 h'),badge(state))
def follow(removed=False):return card(hh('Offres et suivi'),st(h3('Offre Maison Awa · Gounghin'),badge('Offre terminée' if removed else 'Offre envoyée'),amount('135 000 F CFA')),rows([('Conversations liées','1'),('Réservations déjà faites','0')]))
def reports(decided=False):
 return card(hh('Signalements'),st(h3('Coordonnées personnelles · Boutique Awa · Pissy'),sub('Reçu le 2 décembre à 09:30 · '+('Décidé' if decided else 'À examiner'))),div('rule',''),st(h3('Autre motif · Wend Électronique · Pissy'),txt('La description promet un modèle qui n’existe pas au catalogue.'),sub('Reçu le 2 décembre à 09:05 · '+('Décidé' if decided else 'À examiner'))))
def request_evidence():return card(hh('Photos de référence de l’acheteur'),div('evidence',ic('photo'),h3('Photo de référence · visuel non disponible')),alink('Photo 1',kind='text',attrs='target="_blank" rel="noopener" aria-label="Photo 1, s’ouvre dans un nouvel onglet"',icon='photo'),sub('Lien valable jusqu’au 2 décembre à 11 h'),sub('Liens privés, ouverts à part : rechargez la page pour en obtenir de nouveaux.'))
def request_past(dismiss=False):
 return card(hh('Décisions'),h3(('Signalements classés' if dismiss else 'Demande retirée')+' · Ben · 2 décembre à 10:15'),txt(DISMISS_REASON if dismiss else REMOVE_REASON),sub('Signalements décidés · 2'),c='audit')
def request_body(removed=False,closed=False):return [request_record('Retirée par Mon Bro' if removed else 'Fermée par l’acheteur' if closed else 'En cours'),follow(removed),reports(removed or closed),request_past(closed) if removed or closed else '',request_evidence()]
def consequences():
 return card(hh('Conséquences par élément'),st(h3('Offre Maison Awa · Gounghin · 135 000 F CFA'),txt('Suspendre les nouveaux engagements')),div('rule',''),st(h3('Conversations liées · 1'),txt('Passer en lecture seule, en gardant l’historique et le suivi existant')),div('rule',''),st(h3('Réservations déjà faites · 0'),txt('Toute réservation existante reste conservée')))
def decide():return card(hh('Décider'),txt(c('moderation','decide.lead')),button('Préparer le retrait',attrs='data-go="S05-demande-390"'),sub(c('moderation','decide.removeHelp')),div('secondary-action',button('Classer les signalements','secondary','data-go="S05-demande-classement"'),sub('La demande reste telle quelle.')))
def request_head(label='Revoir la modération de la demande',state='En cours'):return heading(label,REQUEST+' · '+state)
def proposed(dismiss=False,unknown=False,stale=False):
 result='Classer les signalements' if dismiss else 'Retirer la demande'
 content=[hh('Décision proposée'),row('Personnes concernées','Acheteur '+ACCOUNT),st(h3('Résultat · '+result),txt('La demande reste telle quelle.' if dismiss else c('moderation','remove.resultLine'))),row('Signalements classés','2') if dismiss else row('Prise d’effet','À la confirmation')]
 if stale:content+=[notice('L’aperçu n’est plus valable',c('moderation','remove.stale'),'clock')]
 if unknown:content+=[notice('Réponse non reçue',c('moderation','remove.unknown'),'clock')]
 content+=[form_('dismiss' if dismiss else 'remove',input_('Motif',DISMISS_REASON if dismiss else REMOVE_REASON,area=True,attrs='required maxlength="500"',help=c('moderation','review.reasonHelp')),sub('Ben · Administration · à la confirmation'),button('Prévisualiser à nouveau' if stale else 'Confirmer le classement' if dismiss else 'Confirmer le retrait',attrs='data-send="'+('preview' if stale else 'dismiss' if dismiss else 'remove')+'"'),button('Choisir une autre décision','text','data-go="S05-demande-dossier"'))]
 return card(*content)
frame(34,request_head(),two(request_body(),[decide(),back()]),active='Demandes et offres')
frame(35,request_head('Revoir la modération de la demande','aperçu avant confirmation'),two([request_record(),consequences()],[proposed(),back()]),active='Demandes et offres')
frame(36,request_head('Revoir la modération de la demande','aperçu avant confirmation'),two([request_record(),reports()],[proposed(dismiss=True),back()]),active='Demandes et offres')
frame(37,heading('Décision enregistrée',REQUEST),two([notice('Signalements classés','La demande reste telle quelle.','check','confirmed'),row('Signalements décidés','2')],[audit(DISMISS_REASON),alink('Voir le dossier de modération',kind='secondary',attrs='data-go="S05-demande-dossier"'),back()]),active='Demandes et offres',when='2 décembre à 10:15')
frame(38,request_head('Revoir la modération de la demande','aperçu avant confirmation'),two([request_record(),consequences()],[proposed(unknown=True),back()]),active='Demandes et offres')
frame(39,request_head('Revoir la modération de la demande','aperçu avant confirmation'),notice('Aperçu périmé','Rien n’a été retiré.','clock'),two([request_record(),consequences()],[proposed(stale=True),back()]),active='Demandes et offres')
frame(40,request_head(),notice('La demande a changé','Un signalement est arrivé ou a été décidé entre-temps : rien n’a été classé.'),two([request_record(),reports()],[card(hh('Votre motif, non enregistré'),txt(DISMISS_REASON),c='internal'),button('Relire la demande','secondary','data-retry="read-request"'),back()]),active='Demandes et offres')
frame(41,request_head(),two(request_body(),[notice('Décision réservée à l’Administration',c('moderation','decide.adminOnly'),'lock'),back()]),active='Demandes et offres',role='Support')
frame(42,request_head(state='Retirée par Mon Bro'),two(request_body(removed=True),[notice('Demande retirée',c('moderation','decide.removedOnly'),'info'),back()]),active='Demandes et offres',when='2 décembre à 10:15')
frame(43,request_head(state='Fermée par l’acheteur'),two(request_body(closed=True),[notice('Rien à décider',c('moderation','decide.none'),'info'),back()]),active='Demandes et offres',when='2 décembre à 10:15')
