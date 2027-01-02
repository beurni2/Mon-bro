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

import math
YELLOW='#FFD447'
class PlanFrame(Frame):
 def __init__(self,*args,**kwargs):super().__init__(*args,**kwargs);self.dock_items=[]
 def simulation(self):self.txt('Simulation — aucun argent réel',14,'secondary',space=9)
 def dock(self,*items):self.dock_items=list(items)
 def label(self,text,weight=400,color='ink',space=5):self.txt(text,15,color,weight,space=space)
 def moneyrow(self,left,right,ind=16,weight=700):
  if measure(left,15,400)+measure(right,15,weight)>335:
   self.txt(left,15,'secondary',space=2);self.txt(right,16,'ink',weight,space=6)
  else:
   self.t(ind,self.y+17,left,15,400,'secondary');self.t(374,self.y+17,right,16,weight,'ink',anchor='end');self.y+=32
 def tier(self,label,price,status=''):
  self.t(16,self.y+18,label,15,600 if status=='Actuel' else 400)
  self.t(255,self.y+18,price,15,700,anchor='end')
  if status:self.t(374,self.y+18,status,15,700,anchor='end')
  self.y+=34
 def photo_head(self,name,detail,shop):
  self.photo(16,self.y,60,60);height=self.t(90,self.y+18,name,16,700,width=270,lh=20);self.y+=max(68,height+8)+4
  if detail:self.txt(detail,14,'secondary',space=3)
  if shop:self.txt(shop,14,'secondary',space=12)
 def highlight_price(self,price):
  self.txt('Prix collectif provisoire',15,'ink',600,space=3)
  width=measure(price,28,700)+18;self.rect(16,self.y,width,38,YELLOW,rx=4);self.t(25,self.y+28,price,28,700,'ink');self.y+=49
 def finish(self):
  # Every bottom control has its own 48-point target and is outside the screen body.
  navh=72 if self.tab else 0
  hs=[]
  for kind,text in self.dock_items:
   if kind in ('primary','secondary','disabled'): hs.append(48)
   elif kind=='note':hs.append(max(20,len(wrap(text,358,14,600))*19))
   else:hs.append(max(20,len(wrap(text,358,14,600))*19))
  dh=0 if not hs else 16+sum(hs)+8*(len(hs)-1)+12
  height=max(844,int(math.ceil(self.y+20+dh+navh)))
  if self.dock_items:
   y=height-navh-dh;self.rect(0,y,390,dh,C['surface']);self.line(0,y,390,y);y+=10
   for (kind,text),h in zip(self.dock_items,hs):
    if kind in ('primary','secondary','disabled'):
     fill=C['forest'] if kind=='primary' else C['surface'];stroke=C['control'] if kind=='disabled' else C['forest'];col='cream' if kind=='primary' else ('secondary' if kind=='disabled' else 'forest');self.rect(16,y,358,48,fill,stroke,12,1,'4 3' if kind=='disabled' else None);self.t(195,y+30,text,16,700,col,anchor='middle')
    else:
     self.t(195,y+15,text,14,600,'secondary' if kind in ('hint','note') else 'forest',width=358,lh=19,anchor='middle')
    y+=h+8
  self.nav(height)
  svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="390" height="{height+46}" viewBox="0 0 390 {height+46}" role="img"><title>{esc(self.name)}</title><desc>{esc(self.date)}. Maquette Mon Bro.</desc><rect width="390" height="{height}" fill="{C["cream"]}"/>'+''.join(self.parts)+f'<rect x="0" y="{height}" width="390" height="46" fill="#FFFFFF"/><text x="195" y="{height+27}" fill="{C["forest"]}" font-family="Source Sans 3" font-size="14" font-weight="600" text-anchor="middle">{esc(self.name)}</text></svg>'
  (R/'svg/frames'/f'{self.slug}.svg').write_text(svg,encoding='utf-8')
  return {'title':self.name,'slug':self.slug,'date':self.date,'width_pt':390,'height_pt':height,'export_height_pt':height+46,'png':f'png/frames/{self.slug}.png','svg':f'svg/frames/{self.slug}.svg'}


frames=[]
def save(f):frames.append(f.finish())
def buyer(slug,title,date='Jeudi 3 décembre 2026 · 10 h',head='Plan d’achat'):
 return PlanFrame(title,slug,date,header=head)
def pro(slug,title):return PlanFrame(title,slug,'Jeudi 3 décembre 2026 · 11 h',role='pro',tab='Demandes')
def sim(f):f.simulation()
def h2(f,s):f.txt(s,20,'ink',700,space=8)
def row_price(f,label,price):
 f.t(16,f.y+17,label,15,700 if label=='Maximum' else 400);f.t(374,f.y+17,price,16,700,'ink',anchor='end');f.y+=27

def buying_row(f,product,owner,price,count,proposals):
 y=f.y;f.photo(16,y,60,60);h=f.t(90,y+19,product,16,700,width=278,lh=21);f.y=y+max(30,h+5)
 f.y+=f.t(90,f.y+15,owner,14,400,'secondary',width=278,lh=19)+3
 f.t(90,f.y+16,'Prix souhaité',15,400);f.t(374,f.y+16,price,15,700,anchor='end');f.y+=25
 f.y+=f.t(90,f.y+15,count,14,400,width=278,lh=19)+3
 f.y+=f.t(90,f.y+15,proposals,14,400,'secondary',width=278,lh=19)+3
 f.y+=4;f.rule()

def offer(f,shop,model,price,maximum,deposit,count,deadline):
 f.txt(shop,16,'ink',700,space=2);f.txt(model,14,'secondary',space=5)
 row_price(f,'Prix collectif provisoire',price);row_price(f,'Maximum',maximum)
 f.txt(deposit,15,space=2);f.txt(count,15,space=2);f.txt(deadline,14,'secondary',space=4);f.rule()

offers=[('Maison Awa · Gounghin','Téléviseur 43 pouces · modèle A · Neuf','110 000 F CFA','120 000 F CFA','Acompte · 20 000 F CFA','8/15 paiements confirmés','Jusqu’au samedi 5 décembre à 18 h'),('Wend Électronique · Pissy','Téléviseur 43 pouces · modèle B · Neuf','112 000 F CFA','118 000 F CFA','Acompte · 25 000 F CFA','5/12 paiements confirmés','Jusqu’au dimanche 6 décembre à 18 h'),('Boutique Issa · Ouaga 2000','Téléviseur 43 pouces · modèle A · Neuf','105 000 F CFA','115 000 F CFA','Acompte · 20 000 F CFA','6/20 paiements confirmés','Jusqu’au samedi 5 décembre à 18 h')]

def detail_head(f,people='46 acheteurs intéressés'):
 f.photo_head('Téléviseur 43 pouces','Neuf · Smart TV · Wi-Fi','Plan lancé par Ben')
 f.moneyrow('Prix souhaité','110 000 F CFA');f.txt(people,16,'ink',700,space=4);f.txt('Gounghin · Pissy · Patte d’Oie · Ouaga 2000',15,space=13)

def checks(f,items):
 for label,yes in items:
  f.checkbox(16,f.y+13,yes);f.t(49,f.y+30,label,16,600 if yes else 400);f.y+=48

# 1
f=PlanFrame("B15 / Plans d'achat",'B15-plans-d-achat','Jeudi 3 décembre 2026 · 10 h',tab='Bons plans')
f.t(16,38,'Les bons plans',25,700);f.t(374,36,'Mes plans',16,600,'forest',anchor='end');f.y=56
f.rect(16,f.y,173,48,C['surface'],C['control'],12);f.t(102,f.y+30,'Plans d’offre',15,600,'forest',anchor='middle')
f.rect(195,f.y,179,48,C['surface'],C['forest'],12,2);f.icon('check',204,f.y+14,18);f.t(287,f.y+30,'Plans d’achat',15,700,'forest',anchor='middle');f.y+=66
buying_row(f,'Téléviseur 43 pouces','Plan lancé par Ben','110 000 F CFA','46 acheteurs intéressés','3 propositions de boutiques')
buying_row(f,'Groupe électrogène 2 kVA','Plan lancé par Karim','160 000 F CFA','21 acheteurs intéressés','1 proposition de boutique')
buying_row(f,'Congélateur 100 L','Plan lancé par toi','95 000 F CFA','12 acheteurs intéressés','Aucune proposition de boutique pour le moment')
f.dock(('primary','Créer un Plan d’achat'));save(f)
# 2
f=buyer('B32-prix-et-zones','B32 / Prix et zones');f.txt('Téléviseur 43 pouces',20,'ink',700,space=3);f.txt('Smart TV · Wi-Fi',15,'secondary',space=0);f.link('Changer de produit');f.txt('État',16,'ink',700,space=6)
for x,w,label,selected in [(16,93,'Neuf',True),(115,126,'D’occasion',False),(247,127,'Peu importe',False)]:
 f.rect(x,f.y,w,48,C['surface'],C['forest'] if selected else C['control'],24,2 if selected else 1)
 if selected:f.icon('check',x+8,f.y+15,17)
 f.t(x+w/2+(6 if selected else 0),f.y+30,label,15,600,'forest' if selected else 'ink',anchor='middle')
f.y+=62;f.txt('Prix souhaité',16,'ink',700,space=4);f.field('100 000 F CFA');f.txt('Tout le monde verra ce prix.',14,'secondary',space=12)
h2(f,'Où veux-tu retirer le produit ?');checks(f,[('Gounghin',True),('Pissy',True),('Patte d’Oie',True)]);f.link('Ajouter une zone');f.dock(('primary','Continuer'));save(f)
# 3
f=buyer('B32-un-plan-existe-deja','B32 / Un plan existe déjà');h2(f,'Un Plan d’achat existe déjà pour ce produit')
buying_row(f,'Téléviseur 43 pouces','Plan lancé par Ben','110 000 F CFA','46 acheteurs intéressés','3 propositions de boutiques')
f.txt('Prix souhaité · 110 000 F CFA, au lieu de 100 000 F CFA',15,space=6);f.txt('Aussi à Ouaga 2000',15,space=12)
f.dock(('secondary','Voir ce plan'),('secondary','Continuer avec le mien'));save(f)
# 4
f=buyer('B32-publier','B32 / Publier');h2(f,'Voici ce que tout le monde verra.')
f.txt('Plan lancé par Debby',16,'ink',600,space=8);f.txt('Téléviseur 43 pouces · Neuf · Smart TV · Wi-Fi',16,'ink',700,space=8);f.moneyrow('Prix souhaité','100 000 F CFA');f.txt('Gounghin · Pissy · Patte d’Oie',15,space=16);f.txt('Les boutiques pourront proposer leurs conditions.',15,space=8)
f.dock(('hint','Aucun paiement pour créer ce plan.'),('primary','Publier le Plan d’achat'));save(f)
# 5
f=buyer('B33-detail','B33 / Détail');detail_head(f);h2(f,'3 propositions de boutiques');sim(f)
for o in offers:offer(f,*o)
f.link('Partager');f.dock(('hint','Aucun paiement pour rejoindre ce plan.'),('primary','Rejoindre le plan'));save(f)
# 6
f=buyer('B33-zones-du-plan','B33 / Zones du plan');f.title('Où peux-tu retirer le produit ?',24)
checks(f,[('Gounghin',True),('Pissy',True),('Patte d’Oie',False),('Ouaga 2000',False)]);f.txt('Ces zones comptent pour ce plan seulement.',15,'secondary',space=10);f.dock(('primary','Rejoindre avec ces 2 zones'));save(f)
# 7
f=buyer('B34-propositions','B34 / Propositions');f.txt('Plan rejoint',20,'ink',700,space=6);f.txt('47 acheteurs intéressés',16,'ink',700,space=7);f.moneyrow('Prix souhaité','110 000 F CFA');f.txt('Tes zones pour ce plan',15,'ink',700,space=1)
f.t(16,f.y+20,'Gounghin · Pissy',15);f.t(374,f.y+20,'Modifier',15,600,'forest',anchor='end');f.y+=48
h2(f,'Propositions de boutiques');sim(f)
for o in offers[:2]:offer(f,*o)
h2(f,'Hors de tes zones pour ce plan');offer(f,*offers[2]);f.link('Partager');f.link('Quitter le plan');save(f)
# 8
f=buyer('B34-ajouter-une-zone','B34 / Ajouter une zone',head='Plan d’offre');sim(f)
f.photo_head('Téléviseur 43 pouces · modèle A','Neuf · garantie 12 mois','Boutique Issa · Ouaga 2000')
f.txt('Retrait à Ouaga 2000, en dehors de tes zones pour ce plan.',15,'ink',600,space=3);f.txt('Ouaga 2000 · rue de l’école · Ouagadougou',14,'secondary',space=13)
f.highlight_price('105 000 F CFA');f.txt('6/20 paiements confirmés',16,'ink',700,space=3);f.txt('Encore 4 pour atteindre 100 000 F CFA',15,'secondary',space=9)
for a,b,c in [('1 à 4 acheteurs','115 000 F CFA','Maximum'),('5 à 9','105 000 F CFA','Actuel'),('10 à 19','100 000 F CFA',''),('20','95 000 F CFA','Objectif')]:f.tier(a,b,c)
f.y+=7;f.txt('Acompte · 20 000 F CFA',16,'ink',700,space=3);f.txt('Jusqu’au samedi 5 décembre à 18 h',15,space=3);f.txt('Retrait du 7 décembre au 12 décembre à 18 h',15,space=6);f.txt('Moins de 5 acheteurs à la fin : le plan s’arrête et l’argent revient à chacun.',14,'secondary',space=3);f.link('Les conditions du plan');f.rule();f.txt('Ajouter Ouaga 2000 à ce plan ?',20,'ink',700,space=4);f.txt('Tu acceptes d’y retirer le produit. Tes autres zones ne changent pas.',15,space=8)
f.dock(('primary','Ajouter cette zone'),('secondary','Garder mes zones'));save(f)
# 9
f=buyer('B33-mon-plan','B33 / Mon plan');f.txt('Congélateur 100 L',20,'ink',700,space=3);f.txt('Neuf',15,'secondary',space=4);f.txt('Plan lancé par toi',15,'secondary',space=10);f.moneyrow('Prix souhaité','95 000 F CFA');f.txt('12 acheteurs intéressés',16,'ink',700,space=5);f.txt('Gounghin · Pissy · Patte d’Oie',15,space=15);f.txt('Aucune proposition de boutique pour le moment',15,space=10);f.link('Fermer mon plan');f.dock(('primary','Partager mon plan'));save(f)
# 10
f=buyer('B33-cloture','B33 / Clôturé','Vendredi 4 décembre 2026');detail_head(f,'47 acheteurs intéressés');h2(f,'Plan fermé');f.txt('On ne peut plus le rejoindre.',15,space=13);h2(f,'Les offres des boutiques restent ouvertes.');sim(f)
for o in offers:offer(f,*o)
f.link('Partager');save(f)
# 11
f=buyer('B35-mes-plans','B35 / Mes plans',head='Mes plans');h2(f,'Créés');f.txt('Congélateur 100 L',16,'ink',700,space=3);f.txt('12 acheteurs intéressés',15,space=2);f.txt('Aucune proposition de boutique pour le moment',14,'secondary',space=5);f.rule()
h2(f,'Rejoints');f.txt('Téléviseur 43 pouces',16,'ink',700,space=2);f.txt('Plan lancé par Ben',14,'secondary',space=2);f.txt('47 acheteurs intéressés',15,space=2);f.txt('3 propositions de boutiques',14,'secondary',space=5);f.rule()
h2(f,'Participations payées');sim(f);f.txt('Ventilateur sur pied 16 pouces',16,'ink',700,space=2);f.txt('Boutique A · Gounghin',14,'secondary',space=2);f.txt('Tu participes',15,'forest',600,space=2);f.txt('18/30 paiements confirmés',15,space=2);f.txt('Jusqu’au vendredi 4 décembre à 18 h',14,'secondary',space=6);save(f)
# 12
f=pro('M23-demandes','M23 / Demandes');f.title('Demandes',26);f.txt('Des acheteurs cherchent ces produits. Proposez votre prix.',14,'secondary',space=10)
# Existing request, rendered as a simple line without quantity.
f.txt('Téléviseur 43 pouces',16,'ink',700,space=3);f.txt('Smart TV · Wi-Fi',15,space=2);f.txt('Neuf',15,space=2);f.txt('Expire le 9 décembre à 10 h',14,'secondary',space=6);f.rule()
h2(f,'Plans d’achat');f.txt('Téléviseur 43 pouces',16,'ink',700,space=3);f.txt('Neuf',15,space=2);f.txt('Prix souhaité · 110 000 F CFA',15,space=2);f.txt('38 acheteurs peuvent retirer à Gounghin',15,'ink',700,space=8);save(f)
# 13
f=pro('M23-repondre','M23 / Répondre');f.title('Répondre à un Plan d’achat',24);f.txt('Téléviseur 43 pouces',20,'ink',700,space=2);f.txt('Neuf · Smart TV · Wi-Fi',15,'secondary',space=3);f.txt('Plan lancé par Ben',15,'secondary',space=8);f.moneyrow('Prix souhaité','110 000 F CFA')
f.txt('38 acheteurs peuvent retirer à Gounghin',25,'ink',700,space=2);f.txt('sur 47 acheteurs intéressés',15,'secondary',space=14)
h2(f,'Zones acceptées par les participants');f.txt('Le même acheteur peut compter dans plusieurs zones.',15,'secondary',space=9)
for label,value in [('Gounghin','38'),('Pissy','32'),('Patte d’Oie','26'),('Ouaga 2000','19')]:
 f.t(16,f.y+21,label,16);f.t(374,f.y+21,value,16,700,anchor='end');f.y+=42
f.y+=6;f.txt('Chaque acheteur décidera seul de payer ou non.',15,space=8);f.dock(('primary','Créer un Plan d’offre'));save(f)

(R/'manifest.json').write_text(json.dumps({'title':'Mon Bro · Plans d’achat · Handoff 9','reference':'aujourd-hui.jpg fourni dans le chat','frames':frames},ensure_ascii=False,indent=2),encoding='utf-8')
print('Created',len(frames),'SVG frames')
