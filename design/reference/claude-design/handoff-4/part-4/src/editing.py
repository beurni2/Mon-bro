from parts import *

def edit_form():
 return [heading(c('edit','heading'),c('edit','intro')),refline(),product(change=True),card(hh('Tes caractéristiques'),fixed('Taille d’écran','43 pouces'),row('Marque','Toutes marques'),option('Smart TV · obligatoire',True,'smart',attrs='data-edit-field'),option('Wi-Fi · obligatoire',True,'wifi',attrs='data-edit-field')),
 card(hh('Résolution · préférence'),option('Je ne sais pas',True,'resolution',radio=True,attrs='data-edit-field'),option('HD',False,'resolution',radio=True,attrs='data-edit-field'),option('Full HD',False,'resolution',radio=True,attrs='data-edit-field'),option('4K',False,'resolution',radio=True,attrs='data-edit-field'),sub('Aucune exigence sur ce point.')),
 card(hh('État'),option('Neuf',True,'condition',radio=True,attrs='data-edit-field'),option('D’occasion',False,'condition',radio=True,attrs='data-edit-field'),option('Peu importe',False,'condition',radio=True,attrs='data-edit-field')),
 text_input('Quantité','1',attrs='inputmode="numeric" data-edit-field data-quantity'),
 card(hh('Garantie minimale'),option('Non précisée',True,'warranty',radio=True,attrs='data-edit-field'),option('Souhaitée',False,'warranty',radio=True,attrs='data-edit-field'),option('Obligatoire',False,'warranty',radio=True,attrs='data-edit-field'),sub('Les boutiques indiqueront la garantie proposée.')),
 card(hh('Acceptes-tu des alternatives ?'),option('Oui, avec mon accord avant de réserver',True,'alternatives',radio=True,attrs='data-edit-field'),option('Non, uniquement le produit choisi',False,'alternatives',radio=True,attrs='data-edit-field')),
 text_input('Ta description','Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.',area=True,attrs='data-edit-field',help=c('compose','descriptionHint')),budget(edit=True),hh('Photo de référence · facultatif'),button('Ajouter une photo privée','secondary',icon='photo'),sub(c('compose','photoHint'))]
frame(21,*edit_form(),head=c('edit','header'),action=st('<p class="fine" data-no-changes>Tu n’as rien modifié.</p>',button(c('edit','next'),'','data-review-edit',True)),back='demander avant d’abandonner les modifications',attrs='data-edit-form data-expected-version="1"')
frame(22,heading(c('edit','leaveTitle')),txt(c('edit','leaveBody')),head=c('edit','header'),action=button(c('edit','leaveStay'),'','data-keep-edit'),secondary=button(c('edit','leaveDrop'),'secondary','data-discard-edit'),back='continuer à modifier')

def delta(label,old,new):
 return '<div class="delta" data-delta="'+escape(label,quote=True)+'">'+h3(label)+div('delta-values',st(fine('Avant'),el('s','oldamount',old)),st(badge('Modification'),txt(new,'strong')))+'</div>'
def material_notice(material=True):
 return notice(c('edit','materialTitle' if material else 'minorTitle'),c('edit','materialBody' if material else 'minorBody'),'info' if material else 'check',tone='neutral' if material else 'confirmed')
def merchant_view(kind='quantity'):
 newproduct=kind=='product';quantity=2 if kind=='quantity' else 1
 body=[hh('Ce qui change')]+([] if newproduct else [product()])
 if newproduct:
  body += [row(c('edit','productNew'),'Hisense 43″ Smart TV Wi-Fi'),row(c('edit','productOld'),FAMILY),product('Hisense 43″ Smart TV Wi-Fi','exacte','Hisense'),fixed('Marque du produit','Hisense'),card(h3('Marque · Toutes marques'),txt(c('edit','droppedProduct')))]
 if kind=='quantity':body += [delta('Quantité','1','2')]
 body += [rows([('Taille d’écran','43 pouces'),('Exigences','Smart TV · Wi-Fi obligatoires'),('Résolution · obligatoire' if kind=='noeligible' else 'Résolution · préférence','4K' if kind=='noeligible' else 'Je ne sais pas · aucune exigence'),('État','Neuf'),('Quantité',str(quantity)),('Garantie minimale','Non précisée'),('Alternatives','Oui, avec accord avant réservation')])]
 if kind=='noeligible':body += [delta('Résolution','Je ne sais pas · aucune exigence','4K · obligatoire')]
 if kind=='contact':body += [delta('Ta description','Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.','Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi. Contactez-moi au 70 00 00 00.')]
 else:body += [h3('Ta description'),txt('Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.')]
 if kind=='photo':body += [row('Photo de référence','Ajoutée'),reference_photo(),sub(c('publish','photoNote'))]
 body += [hh('Zones de cette recherche'),txt('Gounghin · Pissy · Patte d’Oie')]
 return '<section class="card merchant-preview" data-merchant-preview>'+''.join(body)+'</section>'
def review(index,kind='quantity',error=None,known=False):
 material=kind not in ['contact','photo'];body=[heading(c('edit','reviewTitle'))]
 if error:
  key,bodykey,action=error
  body += [notice(c('edit',key),c('edit',bodykey),'clock' if key=='lostTitle' else 'info' if key in ['changedTitle','expiredTitle'] else 'alert',action=action)]
 body += [material_notice(material)]
 if kind=='contact':body += [notice(c('edit','contactTitle'),c('edit','contactBody'))]
 body += [merchant_view(kind),budget(q=2 if kind=='quantity' else 1)]
 blocked=bool(error)
 secondary=None if known else button(c('edit','keepEditing'),'text','data-continue-edit',blocked)
 frame(index,*body,head=c('edit','header'),action=button(c('edit','save'),'','data-save-edit',blocked),secondary=secondary,back='revenir à ma recherche' if known else 'revenir à mes modifications',attrs='data-edit-review data-expected-version="1"'+(' data-outcome="unknown"' if error and error[0]=='lostTitle' else ''))
review(23,'contact')
review(24)
frame(25,heading(c('edit','reviewTitle')),material_notice(False),budget('120 000 F CFA',old='150 000 F CFA'),notice('',c('edit','lowerBudget'),'lock'),head=c('edit','header'),action=button(c('edit','save'),'','data-save-edit'),secondary=button(c('edit','keepEditing'),'text','data-continue-edit'),back='revenir à mes modifications',attrs='data-edit-review data-edit-kind="budget-only" data-expected-version="1"')
frame(26,notice(c('edit','doneTitle'),c('edit','doneReconfirm',count=2),'check','confirmed',detail='Version 2'),head=c('edit','header'),action=button('Voir ma recherche'),back='revenir à ma recherche')
review(27,error=('lostTitle','lostBody',retry('edit')))
review(28,error=('changedTitle','changedBody',button('Voir ma recherche','secondary')),known=True)
review(29,error=('expiredTitle','expiredBody',button('Voir ma recherche','secondary')),known=True)
frame(30,notice(c('edit','blockedTitle'),c('edit','blockedBody')),head=c('edit','header'),action=button('Voir ma recherche'),back='revenir à ma recherche')
review(31,'noeligible',error=('noneTitle','noneBody',button(c('edit','noneEdit'),'secondary','data-continue-edit')))
review(32,'photo',error=('photoGoneTitle','photoGoneBody',button(c('edit','keepEditing'),'secondary','data-continue-edit')))
frame(33,notice(c('edit','goneTitle'),c('edit','goneBody')),product(),head=c('edit','header'),action=button(c('edit','chooseProduct'),'','data-choose-another'),secondary=button('Voir ma recherche','text'),back='revenir à ma recherche')

def search_model(name,brand):
 return card(catalog_photo(),hh(name),rows([('Marque',brand),('Taille d’écran','43 pouces'),('Smart TV','Oui'),('Wi-Fi','Oui')]),button('Choisir ce modèle','secondary','data-choose-model="'+brand+'"'))
frame(34,heading(c('edit','productTitle'),c('edit','productIntro')),text_input('Ta recherche','téléviseur 43',attrs='data-catalog-words enterkeyhint="search"'),zone_summary(),heading('Choisis ton produit'),product(),button('Voir la famille et ses modèles','secondary','data-see-family'),hh('Modèles du catalogue'),search_model('Hisense 43″ Smart TV Wi-Fi','Hisense'),search_model('TCL 43″ Smart TV Wi-Fi','TCL'),head=c('edit','header'),back='revenir à la modification avec le choix publié inchangé',attrs='data-edit-product-search')
frame(35,heading('Un modèle précis ou toutes marques ?'),div('modelsgrid',search_model('Hisense 43″ Smart TV Wi-Fi','Hisense'),search_model('TCL 43″ Smart TV Wi-Fi','TCL')),product(),sub('Tu gardes le choix entre les modèles qui répondent à tes exigences.'),head=c('edit','header'),action=button('Garder toutes les marques','','data-keep-family'),back='revenir aux résultats de catalogue de la modification')
review(36,'product')
review(37,'product',error=('productGoneTitle','productGoneBody',button(c('edit','chooseProduct'),'secondary','data-choose-another')))
