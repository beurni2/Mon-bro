from parts import *
from photos import square_record
from editor import image_choice_card
REVOKE_REASON='Droits de la photographie à vérifier.'
def image_to_revoke(multi=False):
 return st(card(hh('Image à retirer'),div('record-photo',catalog_photo('représentative')) if multi else square_record(),h3(TV if not multi else 'Smart TV 43 pouces'),sub('exacte' if not multi else 'représentative')),card(hh('Entrées qui la montrent'),st(h3(TV),fine(VARIANT),button('Choisir une image approuvée','text','data-choose-image-for="'+VARIANT+'"')) if multi else h3(TV),st(h3('Écranor 43EX1 · 43 pouces'),fine(ECRANOR),button('Choisir une image approuvée','text','data-choose-image-for="'+ECRANOR+'"')) if multi else '',txt(c('photos','revoke.entriesAfter'))),snapshot())
def replacement_list(refused=False,many=False):
 rows_=[option('Aucun · Emplacement sans visuel',not refused,name='replacement',value='none',radio=True,attrs='data-replacement'),sub(c('photos','revoke.replacementNoneHelp'))]
 if not refused:
  rows_ += [card(option('img_smart_tv_43 · représentative · Smart TV 43 pouces',name='replacement',value=REPLACEMENT,radio=True,attrs='data-replacement'),catalog_photo('représentative'))]
 if many:rows_ += [card(option('img_ecranor_43ex1_v2 · exacte · Écranor 43EX1',name='replacement',value='img_ecranor_43ex1_v2',radio=True,attrs='data-replacement'),catalog_photo('exacte'))]
 return st(hh('Remplacement'),txt(c('photos','revoke.replacementRefused'),'reason noindent') if refused else '', (text_input('Rechercher','','Identifiant ou produit',attrs='data-filter-replacements') if many else '')+''.join(rows_[:2])+'<div class="replacement-list'+(' long-list' if many else '')+'" tabindex="0" role="group" aria-label="Images de remplacement">'+''.join(rows_[2:])+'</div>',sub(c('photos','revoke.replacementHelp')),sub(c('photos','revoke.replacementMore')) if many else '')
def withdrawal_form(unknown=False,refused=False,many=False,current_image=IMAGE):
 content=[motif(value=REVOKE_REASON,attrs='data-revoke-reason'+(' readonly' if unknown else ''),help_=c('photos','revoke.reasonHelp')),replacement_list(refused,many),notice('Un retrait ne s’annule pas',c('photos','revoke.warning'),'alert','warn'),option('Je confirme le retrait de cette image.',unknown,attrs='data-revoke-confirm'),button('Retirer l’image',attrs='data-submit="revoke-image"',disabled=not unknown),button('Revenir à l’image','text')]
 if unknown:content.insert(0,notice('Retrait sans réponse',c('photos','revoke.unknown'),'clock','warn'))
 return '<section class="card" data-revoke-form data-current-image="'+current_image+'" data-revoke-state="'+('unknown' if unknown else 'invalid-replacement' if refused else 'editing')+'">'+''.join(content)+'</section>'
frame(55,heading('Retirer l’image',IMAGE+' · version 3'),two([image_to_revoke()],[withdrawal_form()]),section='Photothèque',attrs='data-image-withdrawal data-record-version="3"')
frame(56,heading('Retirer l’image',IMAGE+' · version 3'),two([image_to_revoke()],[withdrawal_form(True)]),section='Photothèque',attrs='data-image-withdrawal data-record-version="3"')
frame(57,heading('Retirer l’image',IMAGE+' · version 3'),two([image_to_revoke()],[withdrawal_form(refused=True)]),section='Photothèque',attrs='data-image-withdrawal data-record-version="3"')
frame(58,heading('Image déjà retirée',IMAGE),two([notice('Image déjà retirée','Cette image est déjà retirée : sa fiche garde le motif et la date du retrait.','info')],[button('Voir la fiche de l’image','secondary')]),section='Photothèque',attrs='data-image-already-withdrawn')
frame(59,heading('Éditer la variante exacte',VARIANT+' · '+TV),card(row('Famille','Smart TV 43 pouces'),row('Version publiée','1')),equal([image_choice_card()],[image_choice_card(True)]),section='Familles et variantes',attrs='data-image-card-comparison')
