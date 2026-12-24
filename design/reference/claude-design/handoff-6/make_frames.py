from pathlib import Path
from html import escape
from PIL import ImageFont
import json,re,subprocess
R=Path(__file__).resolve().parent
FONT={400:R/'fonts/SourceSans3-Regular.ttf',600:R/'fonts/SourceSans3-Semibold.ttf',700:R/'fonts/SourceSans3-Bold.ttf'}
C={'forest':'#14533C','cream':'#FAF8F2','surface':'#FFFEFA','ink':'#172D25','secondary':'#4C6255','control':'#718577','line':'#C9D8CE'}
NB='\u00a0'; NN='\u202f'
def fr(s):
 s=re.sub(r'(?<=\d) (?=\d{3}(?:\D|$))',NN,s)
 s=re.sub(r' (?=F\b|[!?:;])',NB,s)
 s=re.sub(r'(?<=\d) (?=h\b)',NB,s)
 return s

def esc(s):return escape(fr(str(s)),quote=True)
def font(size,weight=400):return ImageFont.truetype(str(FONT[weight]),size*4)
def measure(s,size=16,weight=400):return font(size,weight).getlength(fr(s))/4

def wrap(text,width,size=16,weight=400):
 out=[]
 for para in text.split('\n'):
  words=para.split(' '); line=''
  for w in words:
   t=(line+' '+w).strip()
   if line and measure(t,size,weight)>width:out.append(line);line=w
   else:line=t
  out.append(line)
 return out

class Frame:
 def __init__(self,name,slug,date,role='buyer',tab=None,header=None):
  self.name,self.slug,self.date,self.role,self.tab=name,slug,date,role,tab
  self.parts=[];self.y=0
  if role=='pro':self.pro_header('Alimentation Wend' if slug.startswith('M04') or slug.startswith('M08') else 'Maison Awa','Pissy' if slug.startswith('M04') or slug.startswith('M08') else 'Gounghin')
  elif role=='web':self.web_header()
  elif header:self.topbar(header)
  else:self.y=16
 def rect(self,x,y,w,h,fill='none',stroke='none',rx=0,sw=1,dash=None):
  self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"'+(f' stroke-dasharray="{dash}"' if dash else '')+'/>')
 def line(self,x1,y1,x2,y2,color=None,sw=1):self.parts.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color or C["line"]}" stroke-width="{sw}"/>')
 def t(self,x,y,text,size=16,weight=400,color='ink',width=None,lh=None,anchor='start'):
  lh=lh or round(size*1.34); lines=wrap(text,width,size,weight) if width else text.split('\n')
  for i,l in enumerate(lines):self.parts.append(f'<text x="{x}" y="{y+i*lh}" fill="{C.get(color,color)}" font-family="Source Sans 3" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}" style="font-variant-numeric:tabular-nums">{esc(l)}</text>')
  return len(lines)*lh
 def icon(self,name,x,y,sz=22,color='forest',fill='none',label=None):
  paths={'back':'M15 5l-7 7 7 7','next':'M9 5l7 7-7 7','heart':'M12 20.4 4.5 13C.8 9.2 3 4.5 6.8 4.5c2.1 0 3.9 1.2 5.2 3 1.3-1.8 3.1-3 5.2-3 3.8 0 6 4.7 2.3 8.5Z','search':'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4','mic':'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6','pin':'M12 22s7-7 7-13a7 7 0 0 0-14 0c0 6 7 13 7 13ZM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z','image':'M4 4h16v16H4zM5 17l5-5 3 3 3-4 3 4M15 8h.1','home':'M3 10 12 3l9 7M5 9v11h14V9M10 20v-6h4v6','list':'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1','tag':'M3 4h9l9 9-8 8-10-9V4ZM8 8h.1','person':'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 21a7 7 0 0 1 14 0','bag':'M5 8h14l-1 12H6L5 8Zm4 0V7a3 3 0 0 1 6 0v1','shop':'M3 9h18l-2-5H5L3 9ZM5 10v10h14V10M9 20v-6h6v6','check':'M5 12l4 4L19 6'}
  path=paths[name];self.parts.append(f'<g transform="translate({x} {y}) scale({sz/24})" fill="{fill}" stroke="{C.get(color,color)}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'+(f' role="img" aria-label="{esc(label)}"' if label else ' aria-hidden="true"')+f'><path d="{path}"/></g>')
 def topbar(self,title,heart=False,kept=False):
  self.rect(0,0,390,56,C['surface']);self.line(0,56,390,56);self.icon('back',17,17,22);self.t(195,35,title,16,700,'forest',anchor='middle')
  if heart:self.icon('heart',351,17,22,fill=C['forest'] if kept else 'none',label='Retirer des favoris' if kept else 'Ajouter aux favoris')
  self.y=78
 def fav(self,kept=False):self.icon('heart',350,17,22,fill=C['forest'] if kept else 'none',label='Retirer des favoris' if kept else 'Ajouter aux favoris')
 def web_header(self):
  logo=(R/'references/Mon_Bro_Wordmark_Forest.svg').read_text(encoding='utf-8')
  logo=logo.replace('<svg xmlns=', '<svg x="16" y="14" xmlns=',1).replace('width="505" height="101"','width="108" height="22"',1)
  self.rect(0,0,390,56,C['surface']);self.parts.append(logo);self.t(374,33,'La boutique',14,600,'secondary',anchor='end');self.line(0,56,390,56);self.y=78
 def pro_header(self,shop,zone):
  self.rect(0,0,390,66,C['surface']);self.t(16,22,'Espace Pro · '+('Vente' if self.slug.startswith('M09') else 'Responsable'),14,600,'secondary');self.t(16,47,shop,16,700,'forest');self.icon('pin',279,24,18);self.t(374,40,zone,16,700,'forest',anchor='end');self.line(0,66,390,66);self.y=90
 def title(self,text,size=28):self.y+=self.t(16,self.y+size,text,size,700,width=358,lh=34)+8
 def txt(self,text,size=16,color='ink',weight=400,indent=16,width=358,space=10):
  self.y+=self.t(indent,self.y+size,text,size,weight,color,width=width)+space
 def rule(self):self.line(16,self.y+2,374,self.y+2);self.y+=15
 def photo(self,x,y,w=60,h=60):self.rect(x,y,w,h,C['cream'],C['control'],10,1,'3 3');self.icon('image',x+(w-20)/2,y+7,20,'secondary');self.t(x+w/2,y+h-9,'Pas de photo',9,400,'secondary',anchor='middle')
 def product(self,name,small=True):
  h=max(60,len(wrap(name,270,16,700))*21+8);self.photo(16,self.y,60,60);self.t(90,self.y+19,name,16,700,width=275,lh=21);self.y+=h+20
 def button(self,label,kind='primary',w=358,x=16):
  fill=C['forest'] if kind=='primary' else C['surface']; stroke=C['forest']; txt=C['cream'] if kind=='primary' else C['forest'];self.rect(x,self.y,w,48,fill,stroke,12);self.t(x+w/2,self.y+30,label,16,700,txt,anchor='middle');self.y+=60
 def link(self,label,space=0):
  h=self.t(16,self.y+25,label,16,600,'forest',width=340);self.y+=max(48,h+15)+space
 def icon_button(self,name,x,y,label=None):self.icon(name,x+12,y+12,24,label=label)
 def field(self,value,placeholder=False):self.rect(16,self.y,358,48,C['surface'],C['control'],12);self.t(30,self.y+31,value,16,400,'secondary' if placeholder else 'ink');self.y+=60
 def checkbox(self,x,y,checked=False):
  self.rect(x,y,22,22,C['forest'] if checked else C['surface'],C['forest'] if checked else C['control'],4,1.5)
  if checked:self.icon('check',x+2,y+2,18,color='cream')
 def nav(self,height):
  if not self.tab:return
  ispro=self.role=='pro';names=['Accueil','Demandes','Offres','Ventes','Boutique'] if ispro else ['Accueil','Recherches','Bons plans','Moi'];icons=['home','list','tag','bag','shop'] if ispro else ['home','search','tag','person'];start=height-72;self.rect(0,start,390,72,C['surface']);self.line(0,start,390,start);w=390/len(names)
  for i,(label,ic) in enumerate(zip(names,icons)):
   x=w*i+w/2;active=(label==self.tab);self.icon(ic,x-11,start+10,22,'forest' if active else 'secondary');self.t(x,start+48,label,11,700 if active else 400,'forest' if active else 'secondary',anchor='middle')
   if active:self.rect(x-12,start+1,24,3,C['forest'],rx=2)
 def finish(self):
  h=max(844, int(self.y+32+(72 if self.tab else 0)))
  self.nav(h)
  svg=f'''<svg xmlns="http://www.w3.org/2000/svg" width="390" height="{h}" viewBox="0 0 390 {h}" role="img"><title>{esc(self.name)}</title><desc>{esc(self.date)}. Maquette Mon Bro.</desc><rect width="390" height="{h}" fill="{C['cream']}"/>'''+''.join(self.parts)+'</svg>'
  (R/'svg/frames'/f'{self.slug}.svg').write_text(svg,encoding='utf-8')
  return {'title':self.name,'slug':self.slug,'date':self.date,'width_pt':390,'height_pt':h,'png':f'png/frames/{self.slug}.png','svg':f'svg/frames/{self.slug}.svg'}

frames=[]
def save(f):frames.append(f.finish())
rice='Riz parfumé · Marque du Marché · sac de 25 kg';oil='Huile végétale · Marque du Marché · bidon de 5 L';flour='Farine de blé · Marque du Marché · sac de 50 kg';brise='Riz brisé · Grain d’Or · sac de 25 kg'
d2='Mercredi 2 décembre 2026 · 10 h';d3='Jeudi 3 décembre 2026 · 10 h'
# 1
f=Frame('B04 / Prix du Jour','B04-prix-du-jour',d2,tab='Accueil');f.parts.append('<g transform="translate(16 11) scale(.25)" fill="#14533C" fill-rule="evenodd"><path d="M7 0 H60 Q63 0 65 2 L79 16 Q81 18 81 21 V27 Q81 29 79 31 L64 46 H69 Q73 46 76 49 L92 65 Q94 67 94 70 V78 Q94 81 92 83 L77 98 Q75 100 71 100 H7 Q0 100 0 93 V7 Q0 0 7 0 Z M27 14 H53 Q58.5 14 58.5 19.5 V32 Q58.5 38 53 38 H27 Q22 38 22 32 V19.5 Q22 14 27 14 Z M28 56 H58 Q66 56 66 64 V79 Q66 87.5 58 87.5 H28 Q20.5 87.5 20.5 80 V64 Q20.5 56 28 56 Z"/></g>');f.t(48,32,'Bonjour Debby !',21,700);f.icon('pin',260,14,18);f.t(282,29,'Mes 2 zones',15,700,'forest');f.y=60;f.rect(16,f.y,358,166,C['forest'],rx=16);f.t(36,f.y+36,'Les boutiques cherchent',22,700,'cream');f.t(36,f.y+65,'pour toi.',22,700,'cream');f.t(36,f.y+94,'Dis-nous ce que tu veux. Compare leurs offres.',14,400,'cream');f.rect(36,f.y+108,154,48,C['surface'],rx=10);f.t(113,f.y+138,'Trouve-moi ça',15,700,'forest',anchor='middle');f.y+=192;f.t(16,f.y+19,'Le Prix du Jour',20,700);f.t(374,f.y+18,'Comparer',15,600,'forest',anchor='end');f.y+=34
for name,desc in [(rice,'3 boutiques · dès 14 000 F'),(oil,'2 boutiques · dès 5 500 F')]:
 f.t(16,f.y+16,name,15,700,width=350,lh=19);f.y+=42;f.t(16,f.y+15,desc,15,600);f.y+=20;f.t(16,f.y+14,'Prix le plus bas confirmé aujourd’hui à 08:40',13,400,'secondary');f.y+=30;f.rule()
f.t(16,f.y+18,'Bientôt',20,700);f.y+=38;f.t(16,f.y+16,'Les bons plans',16,700);f.y+=35;save(f)
# 2
f=Frame('B10 / Produits','B10-produits',d2,header='Le Prix du Jour');f.txt('Gounghin et Pissy',14,'secondary');f.rect(16,f.y,358,48,C['surface'],C['control'],12);f.icon('search',28,f.y+13,22,'secondary');f.t(59,f.y+30,'Quel produit cherches-tu ?',15,400,'secondary');f.icon('mic',338,f.y+13,22);f.y+=65
packs=[(rice,'3 boutiques · dès 14 000 F'),(oil,'2 boutiques · dès 5 500 F'),('Riz brisé · sac de 25 kg','1 boutique · 16 500 F'),('Riz brisé · sac de 50 kg','1 boutique · 32 000 F'),(brise,'Aucun prix récent'),(flour,'Aucun prix récent')]
for name,p in packs:
 f.photo(16,f.y,54,54);lines=wrap(name,284,15,700);f.t(82,f.y+15,name,15,700,width=284,lh=18);f.t(82,f.y+18*len(lines)+19,p,14,400,'secondary');f.y+=max(73,18*len(lines)+37);f.rule()
save(f)
# 3
f=Frame('B11 / Plusieurs prix','B11-plusieurs-prix',d2,header='Le Prix du Jour');f.fav();f.product(rice);f.txt('Gounghin et Pissy',14,'secondary');f.txt('3 boutiques · 14 000 à 15 000 F CFA',16,'ink',600);f.txt('Prix en boutique',14,'secondary');f.rule()
for shop,price,action in [('Alimentation Wend · Pissy','14 000 F CFA','Voir la boutique'),('Maison Awa · Gounghin','14 500 F CFA','Réserver'),('Boutique A · Gounghin','15 000 F CFA','Voir la boutique')]:
 f.txt(shop,16,'ink',700,space=4);f.txt(price,20,'ink',700,space=3);f.txt('En stock · confirmé aujourd’hui à 08:40',14,'secondary',space=8);f.button(action,'secondary',w=170);f.rule()
f.link('Créer une alerte de prix');save(f)
# 4-5
for sent in [False,True]:
 name='B12 / Envoyée' if sent else 'B11 / Aucun prix';slug='B12-envoyee' if sent else 'B11-aucun-prix';f=Frame(name,slug,d3,header='Le Prix du Jour');f.fav();f.product(rice);f.txt('Gounghin et Pissy',14,'secondary');f.rule();f.txt('Aucun prix récent dans tes zones.',16,'ink',600,space=18)
 if sent:f.txt('Demande envoyée aux boutiques concernées.',16,'ink',700,space=8);f.txt('Elles peuvent répondre jusqu’au 4 décembre à 10 h. Tu retrouveras la réponse dans Recherches.',14,'secondary',space=12)
 else:f.button('Demander le prix');f.txt('4 boutiques de Gounghin et de Pissy recevront ta demande, sans ton nom ni ton numéro.',14,'secondary',space=12);f.link('Élargir mes zones')
 save(f)
#6
f=Frame('B12 / Réponse privée','B12-reponse-privee','Jeudi 3 décembre 2026 · 10:35',header='Prix demandé');f.product(rice);f.rule();f.txt('Réponse privée de Maison Awa',20,'ink',700,space=6);f.txt('Gounghin',15,'secondary',space=14);f.txt('13 800 F CFA',28,'ink',700,space=10);f.txt('Répondu aujourd’hui à 10:30. Ce prix est pour toi, jusqu’au 4 décembre à 10:30.',15,'secondary',space=20);f.button('Réserver');f.link('Voir la boutique');f.link('Voir les prix des boutiques');save(f)
#7
f=Frame('B08 / Recherches et prix','B08-recherches-et-prix','Jeudi 3 décembre 2026 · 10:35',tab='Recherches');f.title('Recherches');f.rect(16,f.y,112,48,C['surface'],C['forest'],24,2);f.t(72,f.y+30,'En cours',16,600,'forest',anchor='middle');f.rect(136,f.y,112,48,C['surface'],C['control'],24);f.t(192,f.y+30,'Historique',16,600,anchor='middle');f.y+=64;f.rect(16,f.y,358,145,C['surface'],C['line'],16);f.t(32,f.y+30,'Téléviseur 43 pouces',18,700);f.t(32,f.y+58,'Quantité 1',14,400,'secondary');f.t(32,f.y+84,'2 offres',16,700);f.t(32,f.y+119,'Expire le 9 décembre à 10 h',14,400,'secondary');f.icon('next',337,f.y+58,20,'ink');f.y+=160
for label,sub in [('Mes prix demandés','1 réponse'),('Mes alertes','2 alertes')]:f.t(16,f.y+20,label,17,700);f.t(16,f.y+41,sub,14,400,'secondary');f.icon('next',345,f.y+17,20,'ink');f.y+=58;f.rule()
save(f)
#8
f=Frame('B08 / Prix demandés','B08-prix-demandes','Jeudi 3 décembre 2026 · 10:35',header='Mes prix demandés')
for name,state in [(rice,'1 réponse privée'),(brise,'En attente jusqu’au 4 décembre à 10 h'),(flour,'Sans réponse')]:
 f.txt(name,16,'ink',700,space=5);f.txt(state,14,'secondary',space=7)
 if state=='Sans réponse':f.link('Demander à nouveau')
 else:f.icon('next',345,f.y-50,20,'ink')
 f.rule()
save(f)
#9
f=Frame('B25 / Créer une alerte','B25-creer-une-alerte',d2,header='Créer une alerte');f.product(rice);f.txt('Ton prix cible',16,'ink',700,space=5);f.field('13 500 F CFA');f.txt('Prix le plus bas confirmé · 14 000 F CFA',14,'secondary',space=8);f.txt('Gounghin et Pissy · pendant 30 jours',14,'secondary',space=24);f.button('Créer l’alerte');save(f)
#10
f=Frame('B25 / Prix cible atteint','B25-prix-cible-atteint','Vendredi 4 décembre 2026 · 09:30',header='Mes alertes');f.txt(rice,16,'ink',700,space=8);f.txt('Ton prix cible est atteint',16,'ink',700,space=3);f.txt('Boutique A · Gounghin',15,'secondary',space=2);f.txt('13 500 F CFA',20,'ink',700,space=2);f.txt('Confirmé aujourd’hui à 9 h',14,'secondary',space=2);f.txt('Gounghin et Pissy · jusqu’au 1er janvier 2027',14,'secondary',space=4);f.link('Voir le prix');f.rule();f.txt(oil,16,'ink',700,space=6);f.txt('Prix cible · 5 000 F CFA',15,'secondary',space=2);f.txt('Gounghin et Pissy · jusqu’au 1er janvier 2027',14,'secondary',space=4);save(f)
#11
f=Frame('B26 / Enregistré','B26-enregistre',d2,header='Favoris');f.txt(rice,16,'ink',700,space=4);f.txt('3 boutiques · dès 14 000 F',14,'secondary');f.rule();f.txt(flour,16,'ink',700,space=4);f.txt('Aucun prix récent',14,'secondary');f.rule();f.txt('Maison Awa · Gounghin',16,'ink',700);f.icon('heart',343,f.y-28,20,fill=C['forest'],label='Retirer des favoris');save(f)
#12
f=Frame('B27 / Achat terminé','B27-achat-termine','Vendredi 4 décembre 2026',header='Mes économies');f.txt('500 F CFA',32,'ink',700,space=14);f.rule();f.txt(rice,16,'ink',700,space=7);f.txt('Payé 13 800 F CFA · Maison Awa',15,space=3);f.txt('3 décembre',14,'secondary',space=8);f.txt('Prix dans une autre boutique ce jour-là',14,'secondary',space=2);f.txt('14 300 F CFA · Alimentation Wend',15,space=9);f.txt('500 F CFA économisés',16,'forest',700);f.rule();f.txt('Ventilateur',16,'ink',700,space=7);f.txt('Payé 22 000 F CFA · Wend Électronique',15,space=5);f.txt('Pas de prix de référence ce jour-là.',14,'secondary');save(f)
#13
f=Frame('M04 / Prix à confirmer','M04-prix-a-confirmer','Jeudi 3 décembre 2026 · 10:45',role='pro',tab='Accueil');f.title('À faire maintenant');f.rect(16,f.y,358,290,C['surface'],C['line'],16);yy=f.y+38
for label in ['2 réservations à remettre','1 problème de stock à régler','3 demandes sans réponse','2 prix à confirmer','1 prix demandé']:
 f.t(32,yy,label,16,600,'forest');f.icon('next',329,yy-15,20);yy+=52
f.y+=320;f.t(195,f.y+20,'Revenir à mes achats',16,600,'forest',anchor='middle');f.y+=50;save(f)
# 14 15
for edit in [False,True]:
 f=Frame('M08 / Modifier un prix' if edit else 'M08 / Confirmer mes prix','M08-modifier-un-prix' if edit else 'M08-confirmer-mes-prix','Jeudi 3 décembre 2026 · 10:45',role='pro');f.title('Confirmer mes prix');f.checkbox(16,f.y+1);f.t(49,f.y+19,'Tout sélectionner',16,600);f.y+=46
 items=[(rice,'14 000 F CFA','En stock · expiré aujourd’hui à 08:40'),(oil,'5 500 F CFA','En stock · expiré aujourd’hui à 08:40'),('Riz brisé · sac de 50 kg','32 000 F CFA','En stock · visible jusqu’à demain à 08:10'),('Riz brisé · sac de 25 kg','Aucun prix','')]
 for i,(n,p,info) in enumerate(items):
  if i<3:f.checkbox(16,f.y+2)
  lines=f.t(49 if i<3 else 16,f.y+18,n,16,700,width=318 if i<3 else 350);f.y+=lines+2
  f.t(49 if i<3 else 16,f.y+17,p,16,600);f.y+=24
  if info:f.t(49 if i<3 else 16,f.y+15,info,14,400,'secondary',width=310);f.y+=22
  if edit and i==0:
   f.t(49,f.y+16,'Votre prix',14,600);f.y+=22;f.rect(49,f.y,292,48,C['surface'],C['control'],12);f.t(62,f.y+30,'14 300',16);f.y+=58;f.parts.append(f'<circle cx="61" cy="{f.y+24}" r="9" fill="none" stroke="#14533C" stroke-width="1.8"/><circle cx="61" cy="{f.y+24}" r="4.5" fill="#14533C"/><circle cx="202" cy="{f.y+24}" r="9" fill="none" stroke="#718577" stroke-width="1.8"/>');f.t(77,f.y+29,'En stock',15);f.t(218,f.y+29,'Indisponible',15);f.y+=52;f.button('Enregistrer','primary',w=160,x=49)
  else:f.t(49 if i<3 else 16,f.y+19,'Modifier' if i<3 else 'Ajouter un prix',15,600,'forest');f.y+=40
  f.rule()
 if not edit:
  f.rect(16,f.y,358,48,C['cream'],C['control'],12,1,'4 3');f.t(195,f.y+30,'Confirmer mes prix',16,700,'secondary',anchor='middle');f.y+=60
 save(f)
#16
f=Frame('M09 / Prix demandés','M09-prix-demandes','Jeudi 3 décembre 2026 · 10:25',role='pro',tab='Demandes');f.title('Demandes');f.txt('Prix demandés',20,'ink',700,space=10);f.txt(rice,16,'ink',700,space=6);f.txt('2 clients demandent ce prix',15,space=3);f.txt('Jusqu’au 4 décembre à 10 h',14,'secondary');f.icon('next',345,f.y-48,20,'ink');f.rule();f.txt('Téléviseur 43 pouces',16,'ink',700,space=6);f.txt('Smart TV · Wi-Fi',15,space=3);f.txt('1 article · Neuf',15);save(f)
#17
f=Frame('M09 / Au client','M09-au-client','Jeudi 3 décembre 2026 · 10:28',role='pro');f.title('Prix demandé');f.product(rice);f.txt('Client 1 sur 2 · demandé aujourd’hui à 10 h',14,'secondary',space=16);f.txt('Votre prix',16,'ink',700,space=6);f.field('13 800 F CFA');f.txt('Seul ce client verra ce prix, pendant 24 heures.',14,'secondary',space=20);f.button('Répondre à ce client');save(f)
#18
f=Frame('M09 / Réponse envoyée','M09-reponse-envoyee','Jeudi 3 décembre 2026 · 10:30',role='pro');f.title('Prix demandé');f.product(rice);f.txt('Réponse envoyée à ce client · 13 800 F CFA',16,'ink',700,space=22);f.button('Répondre au client suivant');f.link('Publier aussi comme prix en boutique');save(f)
#19
f=Frame('M09 / Publier aussi en boutique','M09-publier-aussi-en-boutique','Jeudi 3 décembre 2026 · 10:35',role='pro');f.title('Publier un prix pour tous');f.product(rice);f.txt('Prix en boutique',16,'ink',700,space=6);f.field('14 500 F CFA');f.txt('Tous les acheteurs le verront dans Le Prix du Jour pendant 24 heures.',14,'secondary',space=20);f.button('Publier ce prix');save(f)
#20
f=Frame('W03 / Prix du Jour','W03-prix-du-jour',d2,role='web',header='La boutique');f.title('Maison Awa');f.txt('Gounghin · Ouagadougou',14,'secondary');f.txt('Awa Commerce',14,'secondary',space=20);f.txt('Boutique vérifiée',16,'ink',700,space=2);f.txt('Adresse et façade examinées.',15,space=18);f.txt('Adresse et repère',20,'ink',700,space=4);f.txt('Avenue de la Liberté, secteur 4',15,space=2);f.txt('Face à la station-service',14,'secondary',space=12);f.txt('Horaires',20,'ink',700,space=4);f.txt('Lundi–vendredi · 08:30–12 h, 15 h–19 h',15,space=2);f.txt('Samedi–dimanche · fermé',14,'secondary',space=20);f.txt('Le Prix du Jour',20,'ink',700,space=12)
for name,p in [(rice,'14 500 F CFA'),(oil,'5 700 F CFA')]:
 f.photo(16,f.y,54,54);lines=f.t(82,f.y+15,name,15,700,width=286,lh=19);f.y+=max(56,lines+5);f.t(82,f.y+16,p,17,700);f.y+=24;f.t(82,f.y+14,'En stock · confirmé aujourd’hui à 08:40',13,400,'secondary',width=285);f.y+=29;f.rule()
f.txt('Prix en boutique, valables 24 heures après leur confirmation.',14,'secondary',space=20);f.txt('Avis issus d’achats terminés',20,'ink',700,space=8);f.txt('24 avis',16,'ink',700,space=4);f.txt('Moyenne de chaque note',15,'ink',600,space=5)
for label,val in [('Respect du prix','4,6 / 5'),('Conformité du produit','5 / 5'),('Disponibilité','4 / 5'),('Service','4,5 / 5'),('Retrait','4 / 5')]:
 f.t(16,f.y+16,label,15);f.t(374,f.y+16,val,15,700,anchor='end');f.y+=26
f.rule();f.txt('Achat vérifié · Novembre 2026',15,'ink',700,space=5)
for label,val in [('Respect du prix','5 / 5'),('Conformité du produit','5 / 5'),('Disponibilité','4 / 5'),('Service','5 / 5'),('Retrait','4 / 5')]:
 f.t(16,f.y+16,label,15);f.t(374,f.y+16,val,15,700,anchor='end');f.y+=26
f.txt('Produit conforme, retrait bien organisé.',15,space=5);f.txt('Réponse de la boutique',15,'ink',700,space=3);f.txt('Merci pour votre retour.',15,space=12);f.rule();f.txt('Achat vérifié · Octobre 2026',15,'ink',700,space=5)
for label,val in [('Respect du prix','4 / 5'),('Conformité du produit','5 / 5'),('Disponibilité','3 / 5'),('Service','4 / 5'),('Retrait','5 / 5')]:
 f.t(16,f.y+16,label,15);f.t(374,f.y+16,val,15,700,anchor='end');f.y+=26
f.txt('Les 20 avis les plus récents sont affichés.',14,'secondary',space=8);f.txt('Informations actualisées le 2 décembre à 10 h',14,'secondary');save(f)
(R/'manifest.json').write_text(json.dumps({'title':'Mon Bro · Le Prix du Jour · Handoff 6','reference':'aujourd-hui.webp','frames':frames},ensure_ascii=False,indent=2),encoding='utf-8')
print('Created',len(frames),'SVG frames')
