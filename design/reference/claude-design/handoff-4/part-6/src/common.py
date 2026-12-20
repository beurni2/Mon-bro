from html import escape
from pathlib import Path
from zipfile import ZipFile
import re,json
root=Path(__file__).resolve().parents[1]
refzip=next((root.parent/'upload').glob('mon-bro-claude-design-docs*.zip'),None)
def brand(name,cls):
    local=root/'assets/brand'/(name+'.svg')
    if local.exists():src=local.read_text()
    else:
        with ZipFile(refzip) as z:src=z.read('attach/'+name+'.svg').decode()
    return src.replace('<svg ',f'<svg class="{cls}" ',1)
def word(rev=False):return brand('Mon_Bro_Wordmark_'+('Cream' if rev else 'Forest'),'word')
def symbol():return brand('Mon_Bro_Symbol_Forest','symbol')
paths={
'back':'m14 5-7 7 7 7','next':'m9 5 7 7-7 7','check':'m4 12 5 5L20 6','home':'m3 10 9-7 9 7v10h-6v-6H9v6H3Z','search':'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z','tag':'M3 3h9l9 9-9 9-9-9Z M8 8h.01','user':'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M4 21a8 8 0 0 1 16 0','pin':'M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0Z M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z','shop':'M4 8l2-5h12l2 5v3H4Z M5 12v9h14v-9 M9 20v-6h6v6','bag':'M4 8h16l-1 13H5Z M8 9V7a4 4 0 0 1 8 0v2','clock':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 6v6l4 2','info':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 11v6 M12 7v.1','photo':'M3 4h18v16H3Z M4 17l6-6 4 4 3-3 4 4 M16 8h.01','share':'M7 12l10-6 M7 12l10 6 M7 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z M21 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z M21 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z','lock':'M4 10h16v11H4Z M8 10V7a4 4 0 1 1 8 0v3','receipt':'M5 3h14v18l-3-2-4 2-4-2-3 2Z M8 8h8 M8 12h5','refresh':'M20 8A8 8 0 1 0 20 16 M20 3v5h-5','alert':'m12 3 10 18H2Z M12 9v5 M12 17v.1','copy':'M8 7h12v14H8Z M16 4V2H4v14h2','menu':'M3 6h18 M3 12h18 M3 18h18','sort':'M8 4v16l-3-3 M16 20V4l3 3','zoom':'M20 20l-5-5 M16 9a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z M6 9h6 M9 6v6','busy':'M20 12a8 8 0 1 1-6-7.7','x':'m6 6 12 12 M18 6 6 18','return':'M4 10h9a6 6 0 1 1 0 12 M8 5l-5 5 5 5','file':'M5 2h9l5 5v15H5Z M14 2v6h5 M8 13h8 M8 17h6','filter':'M3 5h18l-7 8v7l-4-2v-5Z','list':'M8 5h13 M8 12h13 M8 19h13 M3 5h.1 M3 12h.1 M3 19h.1','gear':'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z','wifi':'m3 3 18 18 M2 9c2-2 4-3 7-3 M12 6c4 0 7 1 10 3 M5 13c2-2 6-3 9-2 M9 17c2-2 5-2 7 0 M12 20h.1','plus':'M12 4v16 M4 12h16'}
def ic(k):return f'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="{paths[k]}"/></svg>'
def el(tag,cls,body):return f'<{tag} class="{cls}">{body}</{tag}>'
def div(c,*s):return el('div',c,''.join(s))
def span(c,t):return el('span',c,t)
def txt(t,c='body'):return el('p',c,t)
def h(t):return el('h1','',t)
def hh(t):return el('h2','',t)
def h3(t):return el('h3','',t)
def sub(t):return txt(t,'sub')
def fine(t):return txt(t,'fine')
def amount(t):return txt(t,'amount')
def price(t):return txt(t,'amt')
def st(*s):return div('stack',*s)
def card(*s,c=''):return div('card '+c,*s)
def btn(t,k='',icon=None):return div('btn '+k,(ic(icon) if icon else ''),t)
def link(t,icon='next'):return span('link',t+(ic(icon) if icon else ''))
def row(k,v,em=False):return div('row'+(' em' if em else ''),'<span>'+k+'</span>','<b>'+v+'</b>')
def rows(ls):return div('stack tight',*(row(*x) for x in ls))
def sect(t,action=None):return div('spread',hh(t),link(action,None) if action else '')
def wrap(*s):return div('wrap',*s)
def dock(p,s=None,cls=''):return div('actions',btn(p,cls),btn(s,'text','share') if s else '')
def top(t,pub=False):return div('top',word() if pub else span('hit',ic('back')),el('strong','',t),'' if pub else span('balance',''))
def scope(t):return span('scope',ic('pin')+t)
def heading(t,d=''):return div('major',h(t),sub(d) if d else '')
def badge(t,k=''):return span('badge '+k,(span('dot','') if k=='buy' else '')+t)
def nav(i,pro=False):
    names=['Accueil','Demandes','Offres','Ventes','Boutique'] if pro else ['Accueil','Recherches','Bons plans','Moi']
    icons=['home','list','tag','bag','shop'] if pro else ['home','search','tag','user']
    return div('nav',*(div('navitem'+(' on' if j==i else ''),ic(k),v) for j,(v,k) in enumerate(zip(names,icons))))
def prohead(shop,zone):return div('top',div('stack tight',span('fine','Espace Pro'),h3(shop)),scope(zone))
def seg(i):return div('seg',*(span('on' if j==i else '',(ic('check') if j==i else '')+t) for j,t in enumerate(['Plans d’offre','Plans d’achat'])))
def chip(t,on=False):return span('chip'+(' on' if on else ''),(ic('check') if on else '')+t)
def choice(t,on=False,radio=False):return div('choice'+(' on' if on else ''),span('radio' if radio else 'box',ic('check') if on else ''),span('',t))
def photo(t='Photo du produit',k='photo'):return div('photo',ic(k),span('',t))
def panel(title,body,detail='',action='',k='info',tone='neutral'):
    return card(div('pair',div('inline',span('circle',ic(k)),h3(title))),txt(body),sub(detail) if detail else '',link(action) if action else '',c=tone)
fan='Ventilateur sur pied'; tv='Smart TV 43 pouces'; rice='Riz parfumé · Marque du Marché · sac de 25 kg';oil='Huile végétale · Marque du Marché · bidon de 5 L'
shop='Boutique A · Gounghin'; close='Clôture le 4 décembre à 18 h'; close5='Clôture le 5 décembre à 18 h'
def buycard(join=True):return card(badge('Plan d’achat','buy'),hh(tv),sub('Plan lancé par Debby'),h3('47 acheteurs intéressés'),txt('Prix souhaité · 110 000 F'),fine('3 propositions de boutiques'),link('Rejoindre le plan') if join else '')
def offercard(product=fan,branch=shop,prov='12 000 F',maximum='15 000 F',up='3 000 F',goal='10 000 F',count='24/30',known=True):
    return card(badge('Plan d’offre','plan'),div('mediahead',div('major',hh(product),sub(branch)),photo()),div('stack tight',fine('Prix collectif provisoire'),price(prov)),rows([('Prix maximum accepté',maximum),('À payer maintenant',up),('Objectif',goal)]),div('bar','<i style="width:'+str(round(100*int(count.split('/')[0])/int(count.split('/')[1])))+'%"></i>'),h3(count+' paiements confirmés'),sub(('Places disponibles · '+close) if known else 'Disponibilité et clôture à confirmer'),fine('Encore 6 acheteurs pour payer moins !') if product==fan else '',link('Voir le plan'))
def private(j=0):
    model,p,branch,w=[('Hisense 43″','125 000 F','Wend Électronique · Pissy','6 mois'),('TCL 43″','135 000 F','Maison Awa · Gounghin','12 mois')][j]
    return card(badge('Offre privée'),hh(model),sub(branch),fine('Total pour 1 article'),price(p),rows([('État','Neuf'),('Garantie',w),('Frais','0 F'),('Disponibilité','En stock')]),sub('Expire le 4 décembre à 18 h'),link('Voir cette offre'))
def retail(name,branch,p,full=True):return card(badge('Prix du Jour') if full else '',hh(name) if full else h3(branch),sub(branch) if full else '',div('spread',fine('Prix en boutique'),price(p)),sub(('Confirmé aujourd’hui à 08:40' if full else 'Aujourd’hui à 08:40')+' · En stock'),link('Voir la boutique'))
def rangecard():return card(fine('Prix confirmés dans tes zones'),amount('14 000–15 000 F'),sub('3 boutiques · même référence'))
def tier(vertical=False):
    q=[('1 acheteur','15 000 F','past'),('10 acheteurs','13 500 F','live'),('20 acheteurs','12 000 F',''),('30 acheteurs','10 000 F','')]
    cells=[div('tier',span('marker '+m,ic('check') if m=='past' else ''),span('fine',n),'<b>'+p+'</b>','<em>Actuel</em>' if m=='live' else '') for n,p,m in q]
    return div('stack '+('vertical' if vertical else ''),hh('Les paliers de prix'),div('tiergrid',*cells),card(h3('17/30 paiements confirmés'),sub('Encore 3 acheteurs pour atteindre 12 000 F !'),fine('Minimum · 10 acheteurs'),c='sunsoft'))
def field(t,c='',icon=None):return div('field '+c,ic(icon) if icon else '',t)
def note(t):return div('panel neutral',div('inline',ic('info'),txt(t)))
def pick(t='Gounghin'):return card(hh('Retrait à '+t),sub('Du 5 au 7 décembre · Boutique A'))
def financial(on):
    return st(choice('J’accepte le prix maximum, le lieu de retrait et les conditions de ce Plan d’offre.',on),'' if on else txt('Accepte ces conditions pour pouvoir payer.','reason'))
def campaign(pre=False,vertical=False,public=False):
    up='15 000 F' if pre else '3 000 F'
    return top('Plan d’offre',public)+wrap(div('mediahead',heading(fan,shop+' · Neuf'),photo()),card(fine('Prix collectif provisoire'),amount('13 500 F'),div('pricebounds',span('','Maximum · 15 000 F'),span('','Objectif · 10 000 F')),c='dark'),tier(vertical),st(h3(close),sub('Frais · 0 F · Retrait du 5 au 7 décembre')),card(hh('Paiement intégral' if pre else 'Acompte obligatoire'),rows([('À payer maintenant',up),('Solde estimé au retrait','0 F' if pre else '10 500 F'),('Écart avec le prix maximum','1 500 F')])) )+dock('Continuer dans Mon Bro' if public else 'Je participe · '+up,'Partager pour payer moins')
def consent(on):return top('Confirmer ma participation')+wrap(heading(fan,shop+' · 1 article'),card(fine('À payer maintenant · acompte'),amount('3 000 F CFA'),c='dark'),card(hh('Tes montants'),rows([('Prix maximum accepté','15 000 F'),('Prix collectif provisoire','13 500 F'),('Solde estimé au retrait','10 500 F'),('Solde maximum au retrait','12 000 F'),('Frais','0 F')])),hh('Moyen de paiement'),card(div('spread',h3('Réseau A · exemple'),link('Modifier',None))),pick(),sub('Annulation avant le 4 décembre à 18 h.'),link('Consulter les conditions de remboursement'),financial(on))+dock('Payer 3 000 F CFA',cls='' if on else 'disabled')
def proposal(j):
    branch,maxi,prov,dep,count=[('Maison Awa · Gounghin','120 000 F','110 000 F','20 000 F',8),('Wend Électronique · Pissy','118 000 F','112 000 F','18 000 F',5),('Comptoir Issa · Patte d’Oie','115 000 F','108 000 F','20 000 F',2)][j]
    return card(hh(branch),txt(tv+' · Neuve'),rows([('Prix collectif provisoire',prov),('Prix maximum accepté',maxi),('À payer maintenant · acompte',dep)]),fine(str(count)+' paiements confirmés'),sub(close5),link('Voir le Plan d’offre'))
def decision_amount():return card(fine('Montant à encaisser en boutique'),amount('2 500 F CFA'),c='dark')
def digits(text,c=''):
    flags=' disabled' if c=='inactive' else ''
    invalid=' aria-invalid="true"' if c=='invalid' else ''
    control='<input class="onecode" aria-label="Code à six chiffres" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"'+flags+invalid+' oninput="this.value=this.value.replace(/[^0-9]/g,\'\').slice(0,6);this.parentElement.querySelectorAll(\'.digit\').forEach((x,i)=>x.textContent=this.value[i]?\'•\':\'–\')">'
    return div('digits '+c,control,*[span('digit',v) for v in text])
