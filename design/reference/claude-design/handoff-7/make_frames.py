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
  if role=='pro':self.pro_header('Boutique A','Gounghin')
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
  paths={'clock':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2','checkcircle':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l3 3 5-6','back':'M15 5l-7 7 7 7','next':'M9 5l7 7-7 7','heart':'M12 20.4 4.5 13C.8 9.2 3 4.5 6.8 4.5c2.1 0 3.9 1.2 5.2 3 1.3-1.8 3.1-3 5.2-3 3.8 0 6 4.7 2.3 8.5Z','search':'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4','mic':'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6','pin':'M12 22s7-7 7-13a7 7 0 0 0-14 0c0 6 7 13 7 13ZM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z','image':'M4 4h16v16H4zM5 17l5-5 3 3 3-4 3 4M15 8h.1','home':'M3 10 12 3l9 7M5 9v11h14V9M10 20v-6h4v6','list':'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1','tag':'M3 4h9l9 9-8 8-10-9V4ZM8 8h.1','person':'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 21a7 7 0 0 1 14 0','bag':'M5 8h14l-1 12H6L5 8Zm4 0V7a3 3 0 0 1 6 0v1','shop':'M3 9h18l-2-5H5L3 9ZM5 10v10h14V10M9 20v-6h6v6','check':'M5 12l4 4L19 6'}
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
  self.rect(0,0,390,66,C['surface']);self.t(16,22,'Espace Pro · Propriétaire',14,600,'secondary');self.t(16,47,shop,16,700,'forest');self.icon('pin',279,24,18);self.t(374,40,zone,16,700,'forest',anchor='end');self.line(0,66,390,66);self.y=90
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
def sim(f):f.txt('Simulation — aucun argent réel',14,'secondary',space=9)
def amount(f,s,size=28):f.txt(s,size,'ink',700,space=11)
def pair(f,k,v):
  # Values wrap without colliding with a long label.
  left=measure(k,15,400); right=measure(v,15,700)
  if left+right<=330:
   f.t(16,f.y+17,k,15,400,'secondary');f.t(374,f.y+17,v,15,700,'ink',anchor='end');f.y+=32
  else:
   f.txt(k,14,'secondary',space=2);f.txt(v,16,'ink',700,space=6)

def facts(f,product,branch,when,kind=None,ref=None,network=None):
 f.rule();f.txt(product,16,'ink',700,space=5);f.txt(branch,15,'secondary',space=10)
 if kind:f.txt(kind,15,'ink',space=6)
 f.txt(when,15,'secondary',space=6)
 if network:f.txt(network,15,'ink',space=6)
 else:pair(f,'Moyen de paiement','—')
 pair(f,'Référence',ref or '—')

def tickline(f,label,y):f.t(32,y,label,15,600,'forest');f.icon('next',329,y-15,20)
D5='Samedi 5 décembre 2026 · 10 h';D8='Mardi 8 décembre 2026 · 10 h';D10='Jeudi 10 décembre 2026 · 11:30'
rice='Riz parfumé · Marque du Marché · sac de 25 kg';fan='Ventilateur sur pied 16 pouces';polo='Polo en coton · taille M';oil='Huile végétale · Marque du Marché · bidon de 5 L'
# 1
f=Frame('B04 / Paiement en attente','B04-paiement-en-attente',D5,tab='Accueil');f.parts.append('<g transform="translate(16 11) scale(.25)" fill="#14533C" fill-rule="evenodd"><path d="M7 0 H60 Q63 0 65 2 L79 16 Q81 18 81 21 V27 Q81 29 79 31 L64 46 H69 Q73 46 76 49 L92 65 Q94 67 94 70 V78 Q94 81 92 83 L77 98 Q75 100 71 100 H7 Q0 100 0 93 V7 Q0 0 7 0 Z M27 14 H53 Q58.5 14 58.5 19.5 V32 Q58.5 38 53 38 H27 Q22 38 22 32 V19.5 Q22 14 27 14 Z M28 56 H58 Q66 56 66 64 V79 Q66 87.5 58 87.5 H28 Q20.5 87.5 20.5 80 V64 Q20.5 56 28 56 Z"/></g>');f.t(48,32,'Bonjour Debby !',21,700);f.icon('pin',260,14,18);f.t(282,29,'Mes 2 zones',15,700,'forest');f.y=54;sim(f)
f.rect(16,f.y,358,157,C['surface'],C['line'],16);f.t(32,f.y+29,'Paiement en vérification',18,700);f.t(32,f.y+54,'Acompte · 3 000 F CFA',16,700);f.t(32,f.y+79,'Ne paie pas une deuxième fois.',14,400,'secondary');f.t(32,f.y+115,'Suivre ce paiement',16,600,'forest');f.icon('next',335,f.y+98,20);f.y+=177
f.rect(16,f.y,358,166,C['forest'],rx=16);f.t(36,f.y+36,'Les boutiques cherchent',22,700,'cream');f.t(36,f.y+65,'pour toi.',22,700,'cream');f.t(36,f.y+94,'Dis-nous ce que tu veux. Compare leurs offres.',14,400,'cream');f.rect(36,f.y+108,154,48,C['surface'],rx=10);f.t(113,f.y+138,'Trouve-moi ça',15,700,'forest',anchor='middle');f.y+=190;f.t(16,f.y+19,'Le Prix du Jour',20,700);f.t(374,f.y+18,'Comparer',15,600,'forest',anchor='end');f.y+=36
for name,summary in [(rice,'3 boutiques · dès 14 000 F'),(oil,'2 boutiques · dès 5 500 F')]:
 f.y+=f.t(16,f.y+16,name,15,700,width=335,lh=19)+4;f.t(16,f.y+15,summary,15,600);f.y+=20;f.t(16,f.y+14,'Prix le plus bas confirmé aujourd’hui à 08:40',13,400,'secondary');f.y+=26;f.rule()
f.txt('Bientôt',20,'ink',700,space=4);f.txt('Les bons plans',16,'ink',700);save(f)
# 2
f=Frame('B28 / Mes paiements','B28-mes-paiements',D5,header='Mes paiements');sim(f)
rows=[(rice,'Alimentation Wend · Pissy','Acompte · 3 000 F CFA · aujourd’hui','Paiement en vérification',True),(fan,'Boutique A · Gounghin','Paiement intégral · 15 000 F CFA · 3 décembre','Remboursement en cours · 5 000 F CFA',False),(polo,'Maison Awa · Gounghin','Acompte · 1 000 F CFA · 2 décembre','Acompte confirmé',False),(oil,'Boutique A · Gounghin','Paiement intégral · 6 000 F CFA · 1er décembre','Remboursement à vérifier · 6 000 F CFA',True)]
for name,branch,paid,status,needs in rows:
 f.txt(name,16,'ink',700,width=330,space=3);f.txt(branch,14,'secondary',space=4);f.txt(paid,14,'ink',space=3);f.txt(status,15,'ink' if needs else 'secondary',700 if needs else 400,space=8);f.rule()
save(f)
# 3
f=Frame('B28 / En attente','B28-en-attente',D5,header='Suivi du paiement');sim(f);f.title('Paiement en vérification',24);amount(f,'3 000 F CFA');f.txt('Ne paie pas une deuxième fois. Tu peux quitter cette page.',16,space=14);facts(f,rice,'Alimentation Wend · Pissy','Aujourd’hui à 09:50','Acompte','P7QM-4TXD','Réseau A');f.y+=8;f.button('Vérifier le statut');f.link('Obtenir de l’aide');save(f)
# 4
f=Frame('B28 / Confirmé','B28-confirme',D5,header='Suivi du paiement');sim(f);f.title('Acompte confirmé',24);amount(f,'1 000 F CFA');pair(f,'Prix final','2 500 F CFA');pair(f,'À payer au retrait','1 500 F CFA');facts(f,polo,'Maison Awa · Gounghin','2 décembre à 16:20');f.y+=8;f.link('Obtenir de l’aide');save(f)
# 5
f=Frame('B28 / Remboursement partiel','B28-remboursement-partiel',D5,header='Suivi du paiement');sim(f);f.icon('clock',16,f.y+4,24);f.y+=f.t(48,f.y+24,'Remboursement en cours',24,700,width=326,lh=32)+8;amount(f,'5 000 F CFA');f.txt('Différence à te rembourser sur ton moyen de paiement.',15,'secondary',space=16);pair(f,'Paiement intégral','15 000 F CFA');pair(f,'Prix final','10 000 F CFA');pair(f,'À payer au retrait','0 F CFA');facts(f,fan,'Boutique A · Gounghin','3 décembre à 10:12');save(f)
# 6
f=Frame('B28 / Remboursement confirmé','B28-remboursement-confirme','Samedi 5 décembre 2026 · 14:30',header='Suivi du paiement');sim(f);f.icon('checkcircle',16,f.y+4,24);f.y+=f.t(48,f.y+24,'Remboursement confirmé',24,700,width=326,lh=32)+8;amount(f,'5 000 F CFA remboursés',24);f.txt('Aujourd’hui à 14:30',15,'secondary',space=16);pair(f,'Paiement intégral','15 000 F CFA');pair(f,'Prix final','10 000 F CFA');pair(f,'À payer au retrait','0 F CFA');facts(f,fan,'Boutique A · Gounghin','3 décembre à 10:12');save(f)
# 7
f=Frame('B28 / Contre-passé ou en retard','B28-contre-passe-ou-en-retard',D5,header='Suivi du paiement');sim(f);f.title('Remboursement à vérifier',24);amount(f,'6 000 F CFA');f.txt('Ce remboursement est en retard. Mon Bro vérifie avec le prestataire.',15,'secondary',space=15);pair(f,'Paiement intégral','6 000 F CFA');f.txt('Minimum non atteint',15,'ink',600,space=5);facts(f,oil,'Boutique A · Gounghin','1er décembre à 11:05');f.y+=9;f.button('Suivre mon dossier');save(f)
# 8
f=Frame("M18 / Vue d'ensemble",'M18-vue-d-ensemble',D8,role='pro');sim(f);f.title('Argent de la boutique',24);f.txt('Fonds confirmés auprès du prestataire',16,'ink',700,space=3);amount(f,'180 000 F CFA',26)
# indentation marks subparts; labels and amounts read together, not a chart
for name,p in [('Prêt à verser','40 000 F CFA'),('En attente','120 000 F CFA'),('Bloqué','20 000 F CFA')]:
 f.t(30,f.y+17,name,15,600);f.t(340 if name=='Bloqué' else 374,f.y+17,p,15,700,anchor='end');f.y+=29
 if name=='En attente':f.txt('Peut être versé 48 heures après le retrait.',13,'secondary',indent=30,width=340,space=8)
 if name=='Bloqué':f.icon('next',349,f.y-26,17)
f.rule();f.txt('Montant réglé',16,'ink',700,space=3);amount(f,'165 000 F CFA',26)
for name,p in [('7 décembre','120 000 F CFA'),('24 novembre','45 000 F CFA')]:f.t(30,f.y+17,name,15);f.t(374,f.y+17,p,15,700,anchor='end');f.y+=30
f.rule();pair(f,'Plans d’offre en cours','9 000 F CFA');pair(f,'À rembourser aux clients','6 000 F CFA');f.y+=8;f.link('Compte de versement');save(f)
# 9
f=Frame('M18 / Bloqué','M18-bloque',D8,role='pro');sim(f);f.title('Bloqué',24);amount(f,'20 000 F CFA');f.txt('Vos autres ventes sont versées normalement.',15,'secondary',space=14);f.rule()
for when,ref,reason,link in [('Retiré le 5 décembre à 11 h','Vente V5KD-8HWN','Un client a signalé un problème.',True),('Retiré le 5 décembre à 15:20','Vente H6WN-2PQD','Le prestataire indique un autre montant. Mon Bro vérifie.',False)]:
 f.txt(fan,16,'ink',700,space=2);f.txt('10 000 F CFA',20,'ink',700,space=4);f.txt(when,14,'secondary',space=2);f.txt(ref,14,'secondary',space=7);f.txt(reason,15,space=5)
 if link:f.link('Voir le dossier')
 f.rule()
save(f)
# 10
f=Frame('M18 / Compte de versement','M18-compte-de-versement',D8,role='pro');sim(f);f.title('Compte de versement',24);f.txt('Réseau A · numéro se terminant par 42',16,'ink',600,space=6);f.txt('Vérifié',15,'secondary',space=20);f.button('Changer de numéro');f.txt('Nous vous enverrons un code par SMS. Vos versements attendront la vérification du nouveau numéro.',14,'secondary',space=8);save(f)
# 11
f=Frame('M19 / Preuves','M19-preuves',D8,role='pro');sim(f);f.title('Un client a signalé un problème',24);f.txt('Dossier W4RT-6MHC',14,'secondary',space=12);f.txt(fan,16,'ink',700,space=4);f.txt('Vente V5KD-8HWN',14,'secondary',space=5);f.txt('10 000 F CFA bloqués pendant l’examen',16,'ink',700,space=14);f.rule();f.txt('L’article reçu est abîmé.',16,'ink',600,space=16);f.txt('Avez-vous vérifié l’article avec le client avant la remise ?',16,'ink',700,space=12);f.txt('Votre réponse',16,'ink',700,space=4);f.rect(16,f.y,358,100,C['surface'],C['control'],12);f.t(30,f.y+27,'Oui, nous l’avons branché ensemble au comptoir.',16,400,width=330,lh=23);f.y+=110;f.link('Ajouter une photo');f.txt('Répondez avant le 9 décembre à 9 h.',14,'secondary',space=12);f.button('Envoyer ma réponse');save(f)
#12
f=Frame('M19 / Décision','M19-decision',D10,role='pro');sim(f);f.title('Le client sera remboursé',24);f.txt('Dossier W4RT-6MHC',14,'secondary',space=11);f.txt(fan,16,'ink',700,space=4);f.txt('Vente V5KD-8HWN',14,'secondary',space=10);f.txt('10 000 F CFA ne seront pas versés à la boutique.',16,'ink',700,space=10);f.txt('Décision du 10 décembre à 11 h',14,'secondary',space=12);f.rule();f.txt('L’article a été remis avec une grille cassée.',16,space=14);f.link('Contester cette décision');f.txt('Vous pouvez contester cette décision une seule fois.',14,'secondary');save(f)
(R/'manifest.json').write_text(json.dumps({'title':'Mon Bro · Paiements · Handoff 7','reference':'aujourd-hui (1).webp','frames':frames},ensure_ascii=False,indent=2),encoding='utf-8')
print('Created',len(frames),'SVG frames')
