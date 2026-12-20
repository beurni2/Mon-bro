from parts import *
QUESTION='Connais-tu la référence exacte de ce ventilateur ?'
ANSWER='Je ne connais pas la référence exacte.'
def privacy():return notice('',c('suggest','card.submitted'),'lock')
def exchange_history():
 return card(hh('Échanges avec l’équipe catalogue'),h3('Question de l’équipe catalogue'),txt(QUESTION),dated('1er décembre à 11 h'),h3('Ta réponse'),txt(ANSWER),dated('1er décembre à 11:15'))
def in_review():
 return [heading(c('suggest','view.reviewTitle')),badge('Suggestion · En revue'),dated('Envoyée le 1er décembre à 10:10'),privacy(),fan_description(),exchange_history(),draft_card()]
frame(38,*in_review(),head='Ma suggestion',navidx=None,back='revenir à Recherches')
frame(39,heading(c('suggest','view.rejectedTitle')),notice(c('suggest','view.rejectedStatus'),'','info',detail='Suggestion traitée · 2 décembre à 12 h'),card(hh(c('suggest','view.reason')),txt('Référence exacte non précisée.')),fan_description(),draft_card(),txt(c('suggest','view.rejectedBody')),head='Ma suggestion',navidx=None,action=button(c('suggest','view.searchAgain'),'','data-search-other-product'),back='revenir à Recherches')
def answer_state(index,kind):
 body=[heading(c('suggest','view.askedTitle')),badge('Informations demandées'),sub('Suggestion · '+FAN)]
 if kind=='changed':body += [notice(c('suggest','view.changed'),c('suggest','view.changedBody'))]
 body += [card(hh(c('suggest','view.from')),txt(QUESTION),dated('2 décembre à 11 h')),text_input('Ta réponse',ANSWER,area=True,attrs='data-suggestion-answer'+(' readonly' if kind=='lost' else ''),help=c('suggest','view.answerPrivate'))]
 if kind=='lost':body += [notice(c('suggest','view.answerLostTitle'),c('suggest','view.answerLostBody'),'clock',action=retry('suggestion-answer'))]
 if kind=='rate':body += [response_countdown()]
 body += [draft_card()]
 frame(index,*body,head='Ma suggestion',navidx=None,action=button('Envoyer ma réponse','','data-answer-send'+(' data-wait-button' if kind=='rate' else ''),kind in ['lost','rate']),back='revenir à Recherches en conservant le résultat de l’envoi à vérifier' if kind=='lost' else 'revenir à Recherches',attrs='data-suggestion-answer-form data-expected-version="'+('3' if kind=='changed' else '2')+'"'+(' data-command-phase="reviewed-new-version"' if kind=='changed' else '')+(' data-outcome="unknown"' if kind=='lost' else ''))
answer_state(40,'lost')
answer_state(41,'rate')
answer_state(42,'changed')
frame(43,notice(c('suggest','view.goneTitle'),c('suggest','view.goneBody')),head='Ma suggestion',navidx=None,back='revenir à Recherches')
frame(44,offline(when='2 décembre à 12:10',kind='suggestion-read'),*in_review(),head='Ma suggestion',navidx=None,back='revenir à Recherches')
frame(45,heading('Recherches'),tabs(),hh('Recherches publiées'),request_card(),hh('Brouillons privés'),draft_card(),txt(c('searches','suggestionsFailed'),'sub'),head=None,back='quitter l’application')
