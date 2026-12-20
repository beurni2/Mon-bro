from parts import *
def filters():return div('chips',chip('Toutes',True),chip('Réservées · 2'),chip('Expirées · 0'))
def closed(state,ref):
 return card(badge(state),h3('Polo en coton'),sub('Taille M · Neuf · quantité 1'),sub('Réservation '+ref))
frame(35,heading('Réservations de la boutique'),filters(),hh('Réservées'),reservation(held=True,ref='H6PD-2QNC',key='polo-s'),reservation(key='tcl',ref='T9WX-3LBM',short=True,amount_='119 000 F CFA'),hh('Annulées'),closed('Annulée','C4ZN-8RTK'),hh('Retirées'),closed('Retirée','P2LQ-6VHD'),hh('Clôturées'),closed('Clôturée','K5RD-7WTB'),role='Caisse',navidx=3,back='revenir aux ventes')
frame(36,heading('Réservations de la boutique'),offline('2 décembre à 10:30'),div('chips',chip('Toutes',True),chip('Réservées · 1'),chip('Expirées · 1')),hh('Réservées'),reservation(),hh('Expirées'),reservation('Expirée',ref='R-3217'),role='Caisse',navidx=3,back='revenir aux ventes · liste conservée')
frame(37,heading('Réservations de la boutique'),notice('Impossible de charger les réservations','Vous pouvez réessayer.','alert','warn',action=retry()),role='Caisse',navidx=3,back='revenir aux ventes')
frame(38,heading('Réservations de la boutique'),notice('Réservation introuvable','Cette réservation n’est plus dans la liste de la boutique.'),action='Revenir aux réservations',role='Caisse',navidx=3,back='revenir aux réservations',attrs='data-neutral-missing="reservation"')
