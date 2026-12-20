from parts import *

def site_header():return '<header class="site-header">'+word()+fine('La boutique')+'</header>'
def site_footer():return '<footer class="site-footer" aria-label="Informations">'+alink('Conditions d’utilisation','/conditions','text')+alink('Politique de confidentialité','/confidentialite','text')+alink('Aide et contact','/aide','text')+'</footer>'
def branchphoto(n=1,count=1,ratio='4/3'):
 label='Photo '+str(n)+' sur '+str(count)+' de Maison Awa' if count>1 else 'Photo de la boutique · visuel non disponible'
 return '<figure class="branch-photo"><div class="photo branch-placeholder" style="aspect-ratio:'+ratio+'" role="img" aria-label="'+label+'">'+ic('photo')+h3('Photo de la boutique')+sub('Visuel non disponible')+'</div><figcaption class="fine">'+label+'</figcaption></figure>'
def location():return card(hh('Adresse et repère'),div('inline',ic('pin'),txt('Gounghin · Ouagadougou')),txt('Avenue de la Liberté, secteur 4'),sub('Face à la station-service'),hh('Horaires'),txt('Lundi–vendredi · 08:30–12 h, 15 h–19 h'),sub('Samedi–dimanche · fermé'))
def review_summary():return card(hh('24 avis'),h3('Moyenne de chaque note'),rows([(k,v+' / 5') for k,v in zip(RATINGS,['4,6','5','4','4,5','4'])]),c='review-summary')
def storefront(photos=False,reviews_down=False):
 return site_header()+'<main class="wrap storefront-body">'+''.join([heading('Maison Awa','Gounghin · Ouagadougou'),sub('Awa Commerce'),notice('Boutique vérifiée','Adresse et façade examinées.','check','confirmed'),div('branch-photos',branchphoto(1,3,'3/2'),branchphoto(2,3,'3/4'),branchphoto(3,3,'4/3')) if photos else branchphoto(),location(),hh('Plans d’offre actifs'),notice('Aucun Plan d’offre actif','Les prochains plans de cette boutique apparaîtront ici.','tag'),hh('Le Prix du Jour'),notice('Aucun prix récent','Aucun prix confirmé dans les dernières 24 heures.','clock'),hh('Avis issus d’achats terminés'),notice('Avis indisponibles','Réessaie plus tard.') if reviews_down else st(review_summary(),card(review_content()),card(review_content(True)),sub('Les 20 avis les plus récents sont affichés.')),fine('Informations actualisées le 2 décembre à 10 h')])+'</main>'+site_footer()
for n in [44,45,46,47,48]:
 t=EXPECTED[n-1]['title'];w=320 if n==46 else 390
 add(t,storefront(photos=n in [45,46,47],reviews_down=n==48),w,'publicWeb'+(' zoom' if n==47 else ''))
t=EXPECTED[48]['title']
add(t,site_header()+'<main class="wrap storefront-body">'+notice('Service indisponible','Réessaie plus tard.',action=alink('Réessayer','',kind='secondary',attrs='data-native-reload'))+'</main>'+site_footer(),390,'publicWeb')
