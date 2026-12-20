from parts import *
def city_field():return st(h3('Ville'),button('Ouagadougou','secondary','data-city-picker aria-label="Ville, Ouagadougou"',icon='pin'))
def zone_editor(selected,available=None):
 available=OPEN_ZONES if available is None else available
 return st(city_field(),text_input('Rechercher une zone','','Rechercher une zone',attrs='data-zone-search'),'<div class="stack zone-options">'+''.join(option(z,z in selected,'preferred-zone',attrs='data-zone-choice') for z in available)+'</div>', '<p class="fine" data-zone-count aria-live="polite">'+str(len(selected))+' zones sélectionnées</p>')
def profile_card():
 return card(hh('Profil'),row('Prénom','Ben'),row('Numéro','+226 •• •• •• 27'),button('Modifier mon profil','text','data-edit-profile'),'<div class="stack" data-profile-editor hidden>'+text_input('Prénom','Ben',attrs='data-draft-name')+'</div>')
def zones_card(mode):
 if mode=='edit':
  selected=OPEN_ZONES
  return '<section class="card" data-zones-card>'+hh('Mes zones')+zone_editor(selected)+'<p class="badge" data-prefs-pending>Modification en cours</p></section>'
 archived=mode=='archived';current=['Gounghin','Patte d’Oie'] if archived else ZONES
 rest=[sub('Ouagadougou'),txt(' · '.join(current))]
 if archived:rest += [h3('Pissy n’est plus proposée.'),sub(c('settings','archivedBody'))]
 rest += [button('Modifier mes zones','text','data-edit-zones'),'<div class="stack" data-zone-editor hidden>'+zone_editor(current,[z for z in OPEN_ZONES if not archived or z!='Pissy'])+'</div>']
 return '<section class="card" data-zones-card>'+hh('Mes zones')+''.join(rest)+'</section>'

frame(23,step(2,3),heading('Où fais-tu tes achats ?',c('prefs','zonesLead')),sub('Ville · Ouagadougou'),text_input('Rechercher une zone','','Rechercher une zone',attrs='readonly'),fine('3 zones sélectionnées'),notice('Connexion impossible','Tes choix sont conservés sur cet écran.','wifi',action=retry('onboarding-zones')),head='Préférences',action=st(sub('Tu es hors ligne. Reconnecte-toi pour enregistrer.'),button('Enregistrer mes zones','','data-save-onboarding',True)),back='revenir au nom et à la ville en conservant les choix',attrs='data-connectivity="offline"')
frame(24,heading('Mes préférences'),profile_card(),zones_card('edit'),notice('',c('settings','zonesInfo')),head='Mes préférences',action=button('Enregistrer mes préférences','','data-save-preferences'),navidx=3,back='demander avant de quitter les modifications',attrs='data-preferences-mode="edit" data-expected-version="1"')
frame(25,heading('Mes préférences'),profile_card(),zones_card('archived'),notice('',c('settings','zonesInfo')),head='Mes préférences',action=button('Enregistrer mes préférences','','data-save-preferences'),navidx=3,back='revenir à Moi',attrs='data-preferences-mode="archived" data-expected-version="1"')
frame(26,heading(c('settings','guestTitle'),c('settings','guestLead')),zone_editor(ZONES),notice('',c('settings','guestInfo'),'info'),head='Mes zones',action=button('Enregistrer mes zones','','data-save-guest-zones'),navidx=3,back='revenir à Moi sans envoyer de données',attrs='data-preferences-mode="guest"')
frame(27,heading('Mes préférences'),offline('2 décembre à 08:40',retry('preferences-read')),profile_card(),zones_card('offline'),notice('',c('settings','zonesInfo')),head='Mes préférences',action=st(sub('Tu es hors ligne. Vérifie ta connexion pour enregistrer.'),button('Enregistrer mes préférences','','data-save-preferences',True)),navidx=3,back='revenir à Moi en gardant les choix non enregistrés',attrs='data-preferences-mode="offline" data-connectivity="offline"')
