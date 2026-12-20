from parts import *
def compact_request(title,ref,status,qty=1):
 return card(badge(status),sub('Recherche '+ref),hh(title),rows([('Quantité',str(qty)),('État','Neuf')]),dated('Expire le 9 décembre à 10 h'),button('Voir cette demande','secondary'))
frame(9,heading('Demandes'),scope('Gounghin'),sub(c('leads','only')),request_card('Offre envoyée'),compact_request('Téléviseur 32 pouces','B9DK-3TSN','À reconfirmer',2),compact_request('Téléviseur 55 pouces','H6PX-2CRV','En pause'),compact_request('Téléviseur 40 pouces','Z8LF-5GUY','Demande indisponible'),role='Vente',navidx=1,back='revenir à Accueil Pro')
frame(10,heading('Demandes'),scope('Gounghin'),sub(c('leads','only')),offline('2 décembre à 09:30'),request_card(),role='Vente',navidx=1,back='revenir à Accueil Pro · liste conservée')
frame(11,heading('Demande en pause'),request_summary(),notice('En pause',c('leads','pausedBody'),'clock'),button('Préparer une offre','secondary',disabled=True),role='Vente',navidx=1,back='revenir aux demandes')
frame(12,heading('Demande indisponible'),txt(c('leads','closedBody')),action='Revenir aux demandes',role='Vente',navidx=1,back='revenir aux demandes',attrs='data-neutral-missing="request"')
