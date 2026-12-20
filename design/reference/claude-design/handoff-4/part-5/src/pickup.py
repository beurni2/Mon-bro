from parts import *

def code_box(mode='prompt'):
 confirmed=mode=='confirmed';unknown=mode=='unknown'
 box=[hh('Ton code de retrait'),sub('Vérifie le produit et son prix avant de présenter ton code.'),div('inline',ic('check'),fine('Produit et montant vérifiés'))]
 if unknown:box += ['<section data-code-area class="code-area masked-code">'+h3('Code de retrait masqué')+sub(c('pickup','maskedRetryBody'))+'</section>']
 else:
  digits='000028' if confirmed else '000027'
  box += ['<section data-code-area class="code-area"><p class="pickup-code" data-code-digits aria-label="Ton code de retrait : '+ ' '.join(digits)+'">'+digits+'</p>'+fine('Valable jusqu’au '+DEADLINE+'.')+'</section>']
 box += [sub(c('pickup','howTo')),sub(c('pickup','keep'))]
 if unknown:box += [notice('',c('pickup','reissueUnconfirmed'),'clock'),retry('code-reissue')]
 elif confirmed:box += [notice('',c('pickup','reissued'),'check','confirmed')]
 else:box += ['<section class="card" data-reissue-prompt>'+hh(c('pickup','reissueTitle'))+txt(c('pickup','reissueBody'))+button(c('pickup','reissueConfirm'),'','data-reissue-code')+button(c('pickup','reissueKeep'),'secondary','data-keep-code')+'</section>']
 return '<section class="card code-card" data-code-mode="'+mode+'">'+''.join(box)+'</section>'
def pickup_body(mode):
 return [badge('Prêt à retirer'),heading('Ton achat est prêt'),product(),pay_at_pickup(False),branch_card(),pickup_deadline(),code_box(mode),sub('Réservation '+RES)]
frame(7,*pickup_body('prompt'),head='Mon retrait',action=button('Voir ma réservation','secondary'),back='revenir à la réservation et masquer le code',attrs='data-surface="B23" data-code-authorized="true" data-pending-command="code-reissue" data-expected-version="1"')
frame(8,*pickup_body('unknown'),head='Mon retrait',action=button('Voir ma réservation','secondary'),back='revenir à la réservation sans réutiliser un code incertain',attrs='data-surface="B23" data-code-authorized="true" data-pending-command="code-reissue" data-expected-version="1"')
frame(9,badge('Annulée'),heading('Ton retrait'),product(),notice(c('reserve','cancelledTitle'),c('reserve','cancelledReleased'),'check'),sub('Réservation '+RES),head='Mon retrait',action=button('Voir ma réservation'),back='revenir à la réservation',attrs='data-surface="B23" data-code-authorized="false"')
frame(10,notice('',c('reserve','gone')),head='Mon retrait',back='revenir à Mes réservations',attrs='data-surface="B23" data-code-authorized="false"')
