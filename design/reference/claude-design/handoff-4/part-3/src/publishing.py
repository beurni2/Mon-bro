from parts import *
def zone_body(kind):
 body=[step(2,3),heading('Où chercher ?','Zones de cette recherche · Ouagadougou'),card(hh('Tes zones par défaut'),*[option(z,True,'default-zone',disabled=True) for z in ['Gounghin','Pissy','Patte d’Oie']])]
 if kind=='closed':body += [card(hh('Pour cette recherche'),option('Ouaga 2000 · plus desservie',True,'temporary-zone',attrs='data-closed-zone'),sub('Ajoutée à cette recherche uniquement.'))]
 body += [button('Ajouter des zones à cette recherche','secondary','data-open-zones',icon='plus')]
 if kind=='open':
  body += [card(text_input('Rechercher une zone','','Rechercher une zone',attrs='data-zone-search'),option('Ouaga 2000',False,'temporary-zone',attrs='data-temp-zone'),button('Fermer la liste des zones','text','data-close-zones'),c='zonelist')]
 body += [notice('',c('publish','kept',zones='Gounghin, Pissy et Patte d’Oie'))]
 if kind=='counting':body += ['<p class="sub" role="status">Recherche des boutiques de tes zones…</p>']
 elif kind=='rate':body += [countdown('count',c('publish','countLimited'))]
 elif kind=='closed':body += [notice(c('publish','countFailedTitle'),c('publish','zoneClosed'),'alert')]
 else:body += [notice('3 boutiques ont enregistré un produit correspondant dans tes zones.',c('publish','countNote'),'shop')]
 return body
for index,kind in [(18,'open'),(19,'counting'),(20,'rate'),(21,'closed')]:
 frame(index,*zone_body(kind),action=button('Voir l’aperçu boutique','','data-preview',kind!='open'),attrs='data-zone-state="'+kind+'"',back='revenir au produit et aux exigences')

def preview():
 return card(badge('Ce que les boutiques verront'),div('mediahead',st(badge('Famille du catalogue'),hh(FAMILY),sub('Toutes marques')),catalog_photo('représentative')),rows([('Taille d’écran','43 pouces'),('Exigences','Smart TV · Wi-Fi obligatoires'),('Résolution · préférence','Je ne sais pas · aucune exigence'),('État','Neuf'),('Quantité','1'),('Garantie minimale','Non précisée'),('Alternatives','Oui, avec accord avant réservation')]),h3('Ta description'),txt('Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.'))
for index,kind in [(22,'offline'),(23,'lost'),(24,'rate')]:
 alert=countdown('publish',c('publish','rateLimitedBody')) if kind=='rate' else notice(c('publish','offlineTitle' if kind=='offline' else 'lostTitle'),c('publish','offlineBody' if kind=='offline' else 'lostBody'),'wifi' if kind=='offline' else 'clock',action=retry('publish'))
 frame(index,step(3,3),heading('Vérifie ta recherche'),alert,preview(),card(hh('Zones de cette recherche'),txt('Gounghin · Pissy · Patte d’Oie')),private_budget(),dated('Expire le 9 décembre à 10 h'),button('Modifier ma recherche','text',disabled=kind=='lost') if kind!='rate' else '',action=button('Publier ma recherche','','data-send-once="publish"'+(' data-wait-button' if kind=='rate' else ''),True),attrs='data-transaction="publish"',back='revenir aux zones avec le brouillon conservé')
