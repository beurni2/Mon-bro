from parts import *

def reviewrecord():return card(hh('L’avis'),review_content())
def reviewreport():return card(hh('Signalement de la boutique'),h3('Autre motif'),txt('Contenu contesté par la boutique.'),sub('Reçu le 2 décembre à 09:05'),notice('Droit de la boutique',c('reviews','report.shopCannot'),'info'))
def moderationform(message=False,pending=False):
 group='messages' if message else 'reviews'; noun='message' if message else 'avis';label='Message' if message else 'Avis'
 return card(hh('Décision de modération'),notice('Décision peut-être enregistrée',c('reviews','decision.unknown'),'clock') if pending else '',form_('message-decision' if message else 'review-decision',st(choice_(c(group,'decision.kept'),c(group,'decision.keptHelp'),pending and not message,name=noun+'-outcome',value='kept'),choice_(c(group,'decision.hidden'),c(group,'decision.hiddenHelp'),pending and message,name=noun+'-outcome',value='hidden')),input_('Motif','Propos injurieux envers la boutique.' if message and pending else REVIEW_REASON if pending else '',area=True,attrs='required maxlength="500"',help=c('reviews','decision.reasonHelp')),sub(c('messages','decision.everyReport')) if message else '',sub('Ben · Administration · prise d’effet à la confirmation'),button('Enregistrer la décision',attrs='data-send="'+noun+'-decision"'+(' aria-disabled="true"' if not pending else ''))))
def moddecision(message=False,other=False):
 return card(hh('Décision de modération'),badge('Message masqué' if message else 'Avis conservé'),txt('Propos injurieux envers la boutique.' if message else REVIEW_REASON),h3(('Un membre de l’équipe' if other else 'Ben')+' · 2 décembre à '+('10:20' if message else '10 h')),c='audit')
for n in [22,23,24,25,26]:
 rhs=[reviewreport()]
 if n==22:rhs+=[notice('Décision enregistrée','',icon='check',tone='confirmed'),moddecision()]
 elif n==23:rhs+=[notice('Décision réservée à l’Administration',c('reviews','decision.adminOnly'),'lock')]
 elif n==24:rhs+=[notice('Signalement déjà décidé',c('reviews','decision.conflict')),moddecision(other=True),card(hh('Votre motif, non enregistré'),txt(REVIEW_REASON),c='internal')]
 else:rhs+=[moderationform(pending=n==25)]
 rhs+=[back()]
 frame(n,heading('Examiner un avis signalé','rev_awa_b · '+AW),two([reviewrecord()],rhs),section='Avis signalés',role='Support' if n==23 else 'Administration')

def message_row(body,ref,branch,author,reason,note,reporter,when,decided=False):
 return card(h3('Message masqué' if decided else body),sub(('Message '+ref+' · ' if ref else '')+branch),sub(author),txt(reason+(' · '+note if note else '')),sub(reporter+' · '+when),badge('Message masqué') if decided else badge('À examiner'),alink('Voir la décision' if decided else 'Examiner',kind='text',attrs='data-go="'+('S04-message-signale-decide' if decided else 'S04-message-signale')+'"'))
frame(27,heading('Messages signalés'),statusfilters(['À examiner','Décidés','Tous'],2),div('stack queuerows',message_row(ABUSIVE,'msg_tv43_r_awa_2',AW,'Écrit par l’acheteur','Propos abusifs','Insultes envers la boutique.','Signalé par la boutique','2 décembre à 09:20'),message_row(MERCHANT_MESSAGE,'msg_tv51_w_wend_3',WEND,'Écrit par la boutique','Coordonnées personnelles','','Signalé par l’acheteur','2 décembre à 09:41'),message_row('','',AW,'Écrit par l’acheteur','Propos abusifs','Insultes envers la boutique.','Signalé par la boutique','2 décembre à 10:20',True)),div('buttonrow',button('Première page','secondary',disabled=True),button('Page suivante','secondary')),section='Messages signalés',when='2 décembre à 10:20')
frame(28,heading('Messages signalés'),statusfilters(['À examiner','Décidés','Tous']),notice('Aucun dossier à traiter','Les nouveaux dossiers apparaîtront ici.','check'),section='Messages signalés')
def message_record(shop=False):
 return card(hh('Le message'),'<blockquote class="reported-text">'+escape(MERCHANT_MESSAGE if shop else ABUSIVE)+'</blockquote>',sub(('Écrit par la boutique' if shop else 'Écrit par l’acheteur')+' · Envoyé le 2 décembre à '+('09:30' if shop else '09:15')),notice('Message au moment du signalement',c('messages','report.snapshotOnly'),'lock'))
def message_report(shop=False):
 return card(hh('Signalement'),h3('Coordonnées personnelles' if shop else 'Propos abusifs'),txt('Insultes envers la boutique.') if not shop else '',sub(('Signalé par l’acheteur' if shop else 'Signalé par la boutique')+' · Reçu le 2 décembre à '+('09:41' if shop else '09:20')))
for n in [29,30,31,32,33]:
 shop=n==33;branch=WEND if shop else AW;ref='msg_tv51_w_wend_3' if shop else 'msg_tv43_r_awa_2'
 rhs=[message_report(shop)]
 if n==31:rhs+=[notice('Décision enregistrée','',icon='check',tone='confirmed'),moddecision(message=True)]
 elif shop:rhs+=[notice('Décision réservée à l’Administration',c('reviews','decision.adminOnly'),'lock')]
 else:rhs+=[moderationform(message=True,pending=n==32)]
 rhs+=[back()]
 frame(n,heading('Examiner un message signalé','Message '+ref+' · '+branch),two([message_record(shop)],rhs),section='Messages signalés',role='Support' if shop else 'Administration',when='2 décembre à '+('10:20' if n==31 else '10 h'))
