from parts import *

def compare_content(stale=False):
 return [heading('Comparer les offres',FAMILY+' · quantité 1'),private_budget(),button('Ordre d’arrivée','secondary',icon='sort'),offer_card(stale=stale),offer_card('tcl43',stale)]
def overlay(index,under,*contents,label):
 back='fermer '+('le tri et revenir à la comparaison' if index==25 else 'la confirmation et garder cette offre')
 html=top('Ma recherche' if index==25 else 'Offre privée')+'<div class="modalcanvas"><div class="modalunder" inert aria-hidden="true">'+wrap(*under)+'</div><div class="modalshade"></div><section class="sheetbody modalpanel" role="dialog" aria-modal="true" aria-label="'+label+'">'+div('handle','')+''.join(contents)+'</section></div>'+android(back)
 add(EXPECTED[index-1]['title'],html,390,'',back)
overlay(25,compare_content(),hh('Trier les offres'),*[option(v,i==0,'sort',k,True,attrs='data-sort') for i,(k,v) in enumerate(COPY['compare']['sorts'].items())],button('Fermer','text','data-close-dialog'),label='Trier les offres')
frame(26,notice('Hors connexion','Les informations ci-dessous viennent de ta dernière visite.','wifi',action=st(dated('Dernière actualisation · 2 décembre à 10:20'),retry('offers'))),*compare_content(True),head='Ma recherche',navidx=1,back='revenir à Recherches')

def offer_details(key='hisense43',history=False):
 his=key=='hisense43';brand='Hisense' if his else 'TCL';p='125 000 F CFA' if his else '135 000 F CFA'
 return [fine('Recherche '+RREF+' · '+FAMILY),badge('Offre déclinée · Historique' if history else 'Offre privée'),product(brand+' 43″ Smart TV Wi-Fi','exacte',WEND if his else AWA),card(fine('Total pour 1 article'),amount(p),row('Prix unitaire',p),row('Frais obligatoires','0 F CFA')),rows([('État','Neuf'),('Taille d’écran','43 pouces'),('Smart TV','Oui'),('Wi-Fi','Oui'),('Garantie déclarée','6 mois' if his else '12 mois'),('Disponibilité','En stock')]),hh('L’article proposé par la boutique'),div('photo actualphoto',ic('photo'),span('','Photo de l’article proposé'),span('missingcaption','Visuel non disponible')),sub('Les photos de l’article sont distinctes du visuel du catalogue.'),dated('Offre valable jusqu’au 4 décembre à 18 h')]
overlay(27,offer_details(),hh(c('compare','declineTitle')),txt(c('compare','declineBody')),button(c('compare','declineConfirm'),'','data-decline'),button(c('compare','declineCancel'),'secondary','data-close-dialog'),label=c('compare','declineTitle'))
frame(28,notice(c('compare','declinedTitle'),c('compare','declinedBody'),'check'),*offer_details(history=True),head='Historique de l’offre',action=button('Revenir à ma recherche'),back='revenir à ma recherche')
frame(29,notice(c('compare','goneTitle'),c('compare','goneBody')),head='Offre privée',action=button('Revenir à ma recherche'),back='revenir à ma recherche')
frame(30,*offer_details('tcl43'),notice('Une autre offre de cette recherche est réservée.'),card(hh('Maison Awa · Gounghin'),div('inline',ic('pin'),txt('Gounghin'))),button('Poser une question privée','secondary',icon='message'),button('Décliner cette offre','text'),head='Offre privée',back='revenir à Comparer les offres')
