from parts import *
def searchbar(words='téléviseur 43',busy=False):
 return '<form class="searchform" data-search-form>'+text_input('Ta recherche',words,attrs='data-search-input enterkeyhint="search"')+button('Rechercher','secondary','data-search-submit',busy,'search')+'</form>'
def results():
 return [heading('Choisis ton produit'),product(),button('Voir la famille et ses modèles','secondary'),hh('Modèles du catalogue'),card(catalog_photo(),hh('Hisense 43″ Smart TV Wi-Fi'),rows([('Marque','Hisense'),('Taille d’écran','43 pouces'),('Smart TV','Oui'),('Wi-Fi','Oui')]),button('Choisir ce modèle','secondary')),card(catalog_photo(),hh('TCL 43″ Smart TV Wi-Fi'),rows([('Marque','TCL'),('Taille d’écran','43 pouces'),('Smart TV','Oui'),('Wi-Fi','Oui')]),button('Choisir ce modèle','secondary'))]
frame(1,searchbar(),scope('Gounghin · Pissy · Patte d’Oie'),*results(),back='revenir à Accueil avec le texte conservé')
frame(2,searchbar('TCL 43″ Smart TV Wi-Fi'),heading(c('find','noneTitle')),txt(c('find','noneBody')),notice(c('find','privateTitle'),c('find','suggestGuest'),'lock'),action=button('Garder mon brouillon'),back='revenir à la recherche avec le texte conservé')
frame(3,searchbar(busy=True),scope('Gounghin · Pissy · Patte d’Oie'),'<p class="sub" role="status">Recherche dans le catalogue…</p>',back='revenir à Accueil avec le texte conservé')
frame(4,searchbar(),scope('Gounghin · Pissy · Patte d’Oie'),notice(c('find','failedTitle'),c('find','failedBody'),'alert',action=retry('catalog')),back='revenir à Accueil avec le texte conservé')
