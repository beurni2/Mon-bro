from parts import *
CASE_KINDS=['Tous','Problème au retrait','Problème après l’achat','Numéro perdu ou réattribué','Demande de suppression','Autre demande']
CASE_STATES=['Tous','À prendre en charge','Pris en charge','Recours en cours','Résolu']

def queuefilters(filtered=False):return st(statusfilters(CASE_STATES,2 if filtered else 0),statusfilters(CASE_KINDS,3 if filtered else 0,'Filtrer par objet'))
def queueitem(ref,kind,account,phone,state,assignee,opened,updated,held=False):
 return card(div('spread',h3(ref),badge('Retrait suspendu') if held else badge(state)),txt(kind),sub(account+' · +226 •• •• •• '+phone),sub('Écranor 43EX1 · 43 pouces' if held else 'Compte de l’acheteur'),rows([('État',state),('Pris en charge par',assignee),('Ouvert',opened),('Mis à jour',updated)]),alink('Ouvrir le dossier',kind='text',attrs='data-go="S04-dossier"'),c='held-case' if held else '')
frame(9,heading('Dossiers d’assistance',c('cases','queue.sub')),queuefilters(),div('threegrid casequeues',queueitem(CASE,'Problème au retrait',ACCOUNT,'02','Pris en charge','Ben','3 décembre à 11:10','3 décembre à 11:30',True),queueitem('R5JB-7TQS','Numéro perdu ou réattribué','B3KD-5RWU','01','À prendre en charge','Personne','3 décembre à 9 h','3 décembre à 9 h'),queueitem('D9PL-2KXM','Demande de suppression','W2HN-6PLC','48','Pris en charge','Un membre de l’équipe','2 décembre à 15 h','2 décembre à 15:20')),div('buttonrow',button('Première page','secondary',disabled=True),button('Page suivante','secondary')),when='3 décembre à 11:30')
frame(10,heading('Dossiers d’assistance'),queuefilters(),notice('Aucun dossier à traiter',c('cases','queue.empty'),'check'),when='3 décembre à 11:30')
frame(11,heading('Dossiers d’assistance'),queuefilters(True),notice('Aucun résultat pour ces filtres',c('cases','queue.filtered'),'filter',action=button('Effacer les filtres','secondary')),when='3 décembre à 11:30')

def casehead(state='Pris en charge',held=True,team=False):
 ref='R5JB-7TQS' if team else CASE
 return st(heading('Dossier '+ref,('Numéro perdu ou réattribué' if team else 'Problème au retrait')+' · '+state),div('chips',badge('Retrait suspendu',) if held else badge(state)),notice('Retrait suspendu pendant l’examen','La remise reste suspendue pendant l’examen.','lock') if held else '')
def subject(resolved=False,team=False):
 if team:return card(hh('Objet du dossier'),txt(c('cases','case.subjectAccount')))
 return card(hh('Objet du dossier'),rows([('Produit','Écranor 43EX1 · 43 pouces'),('Boutique',WEND),('Réservation','W4RT-6MHC'),('État de la réservation','Close par un dossier' if resolved else 'À retirer'),('État de l’achat','Annulée' if resolved else 'À remettre'),('Total convenu','160 000 F CFA'),('Reste à payer au retrait','0 F CFA' if resolved else '160 000 F CFA')]),st(h3('Échéance'),txt('3 décembre à 17 h, suspendue pendant l’examen')) if not resolved else '')
def historyevent(title,time,body='',by='Ben',private=False,visible=False):
 content=st(div('spread',h3(title),fine('3 décembre à '+time)),fine('Par '+by),div('inline',ic('lock'),h3('Jamais lue par l’acheteur')) if private else badge('Visible par l’acheteur') if visible else '',txt(body) if body else '')
 return '<li class="historyevent'+(' internal' if private else '')+'">'+content+'</li>'
def history(resolved=False,appeal=False,team=False,changed=False):
 if team:
  return card(hh('Historique'),'<ol class="historylist">'+historyevent('Dossier ouvert','9 h','Numéro déclaré perdu par téléphone ; le client demande à sécuriser son compte.','Ben')+'</ol>')
 items=[historyevent('Dossier ouvert','11:10',STATEMENT,'l’acheteur'),historyevent('Preuve ajoutée','11:15','1 photo','l’acheteur'),historyevent('Pris en charge','11:30'),historyevent('Message à l’acheteur','11:30',MESSAGE,visible=True),historyevent('Note interne','11:30',NOTE,private=True)]
 if changed:items.append(historyevent('Note interne','11:45','Rappeler la boutique à 14 h pour la photo du rayon.',private=True))
 if resolved:items.append(historyevent('Dossier résolu','12:30',DECIDED,visible=True))
 if appeal:items.append(historyevent('Recours envoyé','13 h','Je souhaite que les différences avec l’offre soient réexaminées.','l’acheteur'))
 return card(hh('Historique'),'<ol class="historylist">'+''.join(items)+'</ol>')
def record(resolved=False,appeal=False,team=False,changed=False):
 return [masked_account('B3KD-5RWU','01') if team else masked_account(),subject(resolved,team),card(hh('Déclaration'),txt('Numéro déclaré perdu par téléphone ; le client demande à sécuriser son compte.' if team else STATEMENT)),card(hh('Preuves'),txt('Aucune preuve jointe.')) if team else evidence_link('3 décembre à '+('14 h' if appeal else '13:30' if resolved else '12:45' if changed else '12:30')),resolution() if resolved else '',appealcard() if appeal else '',history(resolved,appeal,team,changed)]
def noteform(value='',pending=False):
 return card(hh('Note interne'),form_('case-note',input_('Note',value,area=True,attrs='required maxlength="1000"',help=c('cases','actions.noteHelp')),button('Ajouter la note','secondary','data-send="case-note"')))
def messageform():
 return card(hh('Écrire à l’acheteur'),form_('case-message',input_('Message',area=True,attrs='required maxlength="1000"',help=c('cases','actions.messageHelp')),button('Envoyer le message','secondary','data-send="case-message"')))
def resolveform(team=False):
 opts=choice_('Clore le dossier',c('cases','actions.closedHelp'),name='resolve',value='closed') if team else st(choice_('Lever le blocage',c('cases','actions.hold_liftedHelp'),name='resolve',value='hold_lifted'),choice_('Annuler la réservation',c('cases','actions.reservation_cancelledHelp'),name='resolve',value='reservation_cancelled'))
 return card(hh('Résoudre le dossier'),form_('case-resolution',h3('Issue'),opts,input_('Conclusion du dossier' if team else 'Ce que lira l’acheteur',area=True,attrs='required maxlength="1000"',help=c('cases','actions.studioMessageHelp' if team else 'actions.buyerMessageHelp')),input_('Motif interne',area=True,attrs='required maxlength="500"',help=c('cases','actions.reasonHelp')),sub('Ben · Administration · à la confirmation'),button('Résoudre le dossier',attrs='data-send="case-resolution" aria-disabled="true"')))
def resolution():
 return card(hh('Décision'),badge('Réservation annulée'),rows([('Payé en ligne','0 F CFA'),('Payé au retrait','0 F CFA'),('À rembourser','0 F CFA')]),h3('Ce que lit l’acheteur'),txt(DECIDED),div('internal-text',div('inline',ic('lock'),h3('Motif interne')),txt(REASON)),fine('Décidé par Ben · 3 décembre à 12:30'),c='confirmed')
def appealcard():return card(hh('Recours'),txt('Je souhaite que les différences avec l’offre soient réexaminées.'),sub('Envoyé le 3 décembre à 13 h'),notice('Recours en cours','En attente de la réponse d’un administrateur.','clock'))
def appealform():return card(hh('Répondre au recours'),sub(c('cases','actions.appealHelp')),form_('appeal',input_('Réponse',area=True,attrs='required maxlength="1000"'),input_('Motif interne',area=True,attrs='required maxlength="500"'),button('Répondre au recours',attrs='data-send="appeal"')))
def actions(support=False,team=False,resolved=False,appeal=False,pending=False,changed=False):
 if resolved and not appeal:return [noteform(),back()]
 return ([notice('Décision réservée à l’Administration',c('cases','actions.adminOnly'),'lock')] if support else ([appealform()] if appeal else ([card(hh('Actions'),button('Prendre en charge',attrs='data-send="case-take"'),sub(c('cases','actions.takeHelp')))] if team else [])+[resolveform(team)]))+([] if team else [messageform()])+[noteform('Rappeler la boutique à 14 h pour la photo du rayon.' if pending or changed else '',pending),back()]
for n in [12,13]:frame(n,casehead(),two(record(),actions()),when='3 décembre à 11:30')
frame(14,casehead(),two(record(),actions(support=True)),role='Support',when='3 décembre à 11:30')
frame(15,casehead('À prendre en charge',False,True),two(record(team=True),actions(team=True)),when='3 décembre à 9 h')
frame(16,casehead('Résolu',False),two(record(resolved=True),actions(resolved=True)),when='3 décembre à 12:30')
frame(17,casehead('Recours en cours',False),two(record(resolved=True,appeal=True),actions(resolved=True,appeal=True)),when='3 décembre à 13 h')
frame(18,casehead(),notice('Le dossier a changé',c('cases','actions.changed')),two(record(changed=True),actions(changed=True)),when='3 décembre à 11:45')
frame(19,casehead(),notice('Action peut-être faite',c('cases','actions.unknown'),'clock'),two(record(),actions(pending=True)),when='3 décembre à 11:30')
frame(20,casehead(),two(record(),[notice('Le service a refusé cette action.','Rôle actif · Support'),fine('Référence · '+CASE),back()]),role='Support',when='3 décembre à 11:30')
frame(21,heading('Dossier d’assistance',CASE),notice('Dossier introuvable','Ce dossier est introuvable. Revenez à la file des dossiers.'),back(),when='3 décembre à 11:30')
