from parts import *

def composer(index,model=False,size=False,photo=None,guest=False):
 name='Hisense 43″ Smart TV Wi-Fi' if model else 'Téléviseur Smart TV Wi-Fi' if size else FAMILY
 items=[step(1,3),heading('Que cherches-tu ?'),product(name,'exacte' if model else 'représentative','Hisense' if model else None,True)]
 if size:
  items += [text_input('Taille d’écran · obligatoire','','pouces',attrs='data-size inputmode="decimal" autofocus',error='Saisis un nombre pour continuer.'),sub('Seules les boutiques qui ont un produit avec cette valeur recevront ta recherche.')]
 if model:
  items += [card(hh('Tes caractéristiques'),fixed('Marque','Hisense'),fixed('Taille d’écran','43 pouces'),fixed('Smart TV','Oui'),fixed('Wi-Fi','Oui'))]
 else:
  items += [card(hh('Tes caractéristiques'),row('Marque','Toutes marques'),'' if size else fixed('Taille d’écran','43 pouces'),option('Smart TV · obligatoire',True,name='smart'),option('Wi-Fi · obligatoire',True,name='wifi'))]
 items += [card(hh('Résolution · préférence'),option('Je ne sais pas',True,'resolution',radio=True),option('HD',False,'resolution',radio=True),option('Full HD',False,'resolution',radio=True),option('4K',False,'resolution',radio=True),sub('Aucune exigence sur ce point.')),
  card(hh('État'),option('Neuf',True,'condition',radio=True),option('D’occasion',False,'condition',radio=True),option('Peu importe',False,'condition',radio=True)),
  text_input('Quantité','1',attrs='inputmode="numeric" data-quantity'),
  card(hh('Garantie minimale'),option('Non précisée',True,'warranty',radio=True),option('Souhaitée',False,'warranty',radio=True),option('Obligatoire',False,'warranty',radio=True),sub('Les boutiques indiqueront la garantie proposée.')),
  card(hh('Acceptes-tu des alternatives ?'),option('Oui, avec mon accord avant de réserver',True,'alternatives',radio=True),option('Non, uniquement le produit choisi',False,'alternatives',radio=True)),
  text_input('Ta description','Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.',area=True,help=c('compose','descriptionHint')),private_budget(True),hh(c('compose','photo'))]
 if guest:items += [sub(c('compose','photoGuest'))]
 elif photo:
  items += [reference_photo(),sub(c('compose','photoHint'))]
  if photo=='pending':items += [notice('',c('compose','photoErrors.slow'),'clock'),retry('photo')]
  else:items += [txt(c('compose','photoSent'))]
  items += [button(c('compose','photoRemove'),'text','data-remove-photo')]
 else:items += [button(c('compose','photoAdd'),'secondary',icon='photo'),sub(c('compose','photoHint'))]
 frame(index,*items,action=button('Continuer vers les zones','','data-compose-continue'),attrs='data-composer'+(' data-size-required' if size else ''),back='enregistrer le brouillon et revenir')
composer(5,model=True)
composer(6,size=True)
composer(7,photo='sent')
composer(8,photo='pending')
composer(9,guest=True)
frame(10,step(1,3),heading('Que cherches-tu ?'),'<p class="sub" role="status">Chargement du produit…</p>')
frame(11,step(1,3),heading('Que cherches-tu ?'),notice(c('compose','failedTitle'),c('compose','failedBody'),'alert',action=retry('product')))
frame(12,step(1,3),heading('Que cherches-tu ?'),notice(c('compose','goneTitle'),c('compose','goneBody')),action=button('Changer de produit'))

def suggestion(index,kind):
 unknown=kind=='lost'
 detail='Smart TV de 43 pouces, vue chez un vendeur au 70 12 34 56.' if kind=='contact' else 'Smart TV de 43 pouces. Modèle à identifier.'
 body=[heading(c('suggest','title'),c('suggest','to'))]
 if kind=='contact':body += [notice(c('suggest','contactTitle'),c('suggest','contactBody'),'alert')]
 body += [text_input(c('suggest','name'),FAMILY,attrs='readonly' if unknown else ''),text_input(c('suggest','brand'),'TCL',attrs='readonly' if unknown else '',error=c('suggest','errors.text') if kind=='invalid' else ''),text_input(c('suggest','details'),detail,area=True,attrs=('readonly' if unknown else '')+(' data-contact-field' if kind=='contact' else ''))]
 if kind=='lost':body += [notice(c('suggest','lostTitle'),c('suggest','lostBody'),'clock',action=retry('suggestion'))]
 if kind=='offline':body += [notice(c('suggest','offlineTitle'),c('suggest','offlineBody'),'wifi',action=retry('suggestion'))]
 if kind=='rate':body += [countdown('suggestion',c('suggest','rateLimitedBody'))]
 body += [draft_card()]
 if kind=='contact':primary=button(c('suggest','contactEdit'),'','data-edit-contact');secondary=button(c('suggest','contactSend'),'text','data-send-once="suggestion"')
 else:primary=button(c('suggest','send'),'','data-send-once="suggestion"'+(' data-wait-button' if kind=='rate' else ''),unknown or kind=='rate');secondary=None
 frame(index,*body,action=primary,secondary=secondary,attrs='data-transaction="suggestion"',back='garder le brouillon et revenir à la recherche')
suggestion(13,'contact')
suggestion(14,'invalid')
suggestion(15,'lost')
suggestion(16,'offline')
suggestion(17,'rate')
