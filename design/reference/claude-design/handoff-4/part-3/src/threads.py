from parts import *

def bubble(who,at,message,own=False,hidden=False):
 return '<article class="bubble'+(' own' if own else '')+(' hiddenmessage' if hidden else '')+'" aria-label="'+escape(who+' · '+at,quote=True)+'">'+fine(who)+txt(message)+fine(at)+'</article>'
def report_panel(lost=False):
 attrs='disabled' if lost else 'data-report-reason'
 note='Ce message contient des coordonnées personnelles.' if lost else ''
 return '<section class="card reportpanel" data-report-panel '+('data-outcome="unknown"' if lost else '')+'>'+hh(c('thread','report.title'))+h3(c('thread','report.question'))+''.join(option(v,lost and k=='contact_details','report-reason',k,True,attrs=attrs) for k,v in COPY['thread']['report']['reasons'].items())+text_input(c('thread','report.note'),note,area=True,attrs='data-report-comment'+(' readonly' if lost else ''),help=c('thread','report.noteHint'))+sub(c('thread','report.private'))+(notice(c('thread','report.lostTitle'),c('thread','report.lostBody'),'clock',action=retry('report')) if lost else '')+button(c('thread','report.send'),'secondary','data-report-submit',True)+button(c('thread','report.cancel'),'text','data-report-cancel',lost)+'</section>'
def conversation(index,kind):
 nooffer=kind=='nooffer'
 headmeta='Gounghin' if nooffer else 'Gounghin · Offre TCL 43″ Smart TV Wi-Fi'
 body=[heading('Maison Awa',headmeta),request_summary(nooffer)]
 if not nooffer:body += [bubble('Toi','2 décembre à 12:40','La garantie de 12 mois figure-t-elle sur le reçu ?',True)]
 message='Bonjour, nous avons aussi ce téléviseur à Gounghin. Souhaitez-vous une offre ?' if nooffer else 'Ce message a été masqué par Mon Bro.' if kind=='hidden' else 'Oui, la garantie de 12 mois sera indiquée sur votre reçu.'
 body += [bubble('Maison Awa · Gounghin','2 décembre à 11:05' if nooffer else '2 décembre à 12:45',message,hidden=kind=='hidden')]
 if kind!='hidden':
  body += [button('Message signalé' if kind=='reported' else 'Signaler ce message','text','data-open-report',kind in ['reported','reportlost'])]
 if kind=='report':body += [report_panel()]
 if kind=='reportlost':body += [report_panel(True)]
 if kind=='reported':body += [notice(c('thread','report.done'),c('thread','report.thanks'),'check',tone='confirmed')]
 body += [sub(c('thread','private')),button('Comparer les 2 offres','secondary')]
 if kind=='closed':body += [notice(c('thread','readOnlyTitle'),c('thread','readOnlyBody'),'lock')]
 else:
  value='Vous pouvez m’appeler au 70 00 00 00 ?' if kind=='contact' else 'Est-elle livrée avec son support mural ?' if kind=='lost' else ''
  body += [text_input('Ton message',value,'Écrire à Maison Awa…',area=True,attrs='data-message'+(' readonly' if kind=='lost' else ''))]
  if kind=='contact':body += [notice(c('thread','contactTitle'),c('thread','contactBody'),'info')]
  if kind=='lost':body += [notice(c('thread','lostTitle'),c('thread','lostBody'),'clock',action=retry('message'))]
  body += [button('Envoyer','','data-send-once="message"',kind!='contact')]
 if nooffer:body += [button('Revenir à ma recherche','text')]
 frame(index,*body,head='Conversation privée',navidx=1,back='revenir à ma recherche' if nooffer else 'revenir aux offres à la même position',attrs='data-conversation="'+kind+'"')
conversation(31,'closed')
conversation(32,'hidden')
conversation(33,'contact')
conversation(34,'lost')
frame(35,notice(c('thread','goneTitle'),c('thread','goneBody')),head='Conversation privée',action=button('Revenir à ma recherche'),navidx=1,back='revenir à ma recherche')
conversation(36,'report')
conversation(37,'reported')
conversation(38,'reportlost')
conversation(39,'nooffer')
