from parts import *
def receipt_frame(index,kind='ready',fee=False):
 body=receipt_body(fee)
 if kind=='hidden':body += [saved_review(True)]
 elif kind=='response':body += [saved_review(response=True)]
 elif kind=='none':body += [notice('',c('receipt','review.none'))]
 else:body += [review_form(kind)]
 if kind=='offline':body=[offline('3 décembre à 12:05',retry('receipt-read'))]+body
 frame(index,*body,head='Mon reçu',back='revenir à Mes achats',attrs='data-surface="B24"'+(' data-connectivity="offline"' if kind=='offline' else ''))
receipt_frame(11,'empty',True)
receipt_frame(12)
receipt_frame(13,'refused')
receipt_frame(14,'unknown')
receipt_frame(15,'hidden')
receipt_frame(16,'response')
receipt_frame(17,'none')
frame(18,'<p class="sub" role="status">Chargement de ton reçu…</p>',head='Mon reçu',back='revenir à Mes achats')
frame(19,notice(c('receipt','failed'),c('receipt','failedBody'),'wifi',action=retry('receipt-read')),head='Mon reçu',back='revenir à Mes achats',attrs='data-connectivity="offline"')
receipt_frame(20,'offline')
frame(21,notice(c('receipt','failed'),'','alert',action=retry('receipt-read')),head='Mon reçu',back='revenir à Mes achats')
frame(22,notice('',c('receipt','gone')),head='Mon reçu',back='revenir à Mes achats')
