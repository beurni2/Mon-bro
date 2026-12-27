# The app: a private photo loads small, and whole only when it's opened

Branch `app/st6-photos`, after the founder's « Fix them first » of 27 December 2026. Sources: ux §22 (« Reserve image
dimensions… load full photos on demand »), spec §33, T14, T47, T50, T52, T71. The server's part is on `main`: every private
photo answers `small_url`, a copy of 640 pixels a side at most, beside `url` (`docs/plans/stage-4-small-photos.md`).

## The rule

On a page, a private photo is its small copy. The whole photo is loaded when a person opens it, and only that one. A page
read again doesn't load a photo it already has.

## Where

| Page | Photo | Component |
|---|---|---|
| B09 / Offre | the shop's photos of the actual item, six at most | `src/ui/PrivatePhoto.tsx` |
| M05, M06 / a request to answer | the buyer's reference photo | the same |

Nothing else in the app shows a private photo: the shop's own photos before they're sent are the phone's files, a case's
are counted, and the catalog's and a shop's public page's have sizes of their own.

## How it works

- **The small one** is in a box whose height doesn't change while it loads (ux §22). Its label is there until it has loaded;
  « Photo non disponible » comes under the label only when it couldn't be. Never cached, in memory or on disk, as before
  (T14).
- **The whole one:** a press opens it in the app's sheet, as large as the sheet allows. « Chargement… », then the photo; or
  « Photo non disponible » and « Réessayer », which tries at once and reads the page again. « Fermer », Android's back and
  the shade close it, and a screen reader is back on the photo it opened. While there's no photo to show, its place is
  small, so that both buttons are in view.
- **Larger:** a press on the open photo shows it two and a half times larger, around where it was pressed, to look at a
  detail; it slides under the finger, and another press shows it whole again (ux §03: « tap-to-zoom. Show defects at a usable
  scale »). It's one image, laid out at the larger size from the start, so it's loaded and decoded once.
- **Its address:** each answer signs a new one, and an image that isn't cached loads again at each. So a photo on the page
  keeps the one it was first drawn from, whatever comes after (`useLoaded`). They stay in memory with the rest of the
  answer, never in the phone's copy.
- **A photo that couldn't be loaded**, its address ended or the network cut, is tried at the newest address: at once if
  there's a newer one, then once with the page's next answer, and once when the network is back. Never without a network, and
  never in a loop.
- **A photo that doesn't come:** Android's own requests for an image never time out, and a connection can die in silence.
  After 30 seconds « Chargement… » stays, since it may only be slow, and « Réessayer » comes under it; the small one is
  tried again with the next answer.
- **A photo sent before the small copies** answers with the whole photo for both (`src/api/photos.ts`).

## New words

| The buyer | The shop |
|---|---|
| « Touche une photo pour la voir en grand. » | « Touchez une photo pour la voir en grand. » |
| « Touche encore la photo pour voir un détail. » | « Touchez encore la photo pour voir un détail. » |
| « Touche la photo pour la revoir en entier. » | « Touchez la photo pour la revoir en entier. » |

To a screen reader: « Voir la photo en grand », and each photo's place when there are several, « Photo 2 sur 3 de l'article
proposé par la boutique », « Photo 2 sur 2 de l'acheteur, privée ». Its press has no place, so it enlarges the middle. « Fermer » in Espace Pro's sheet, as the buyer's has it.

## States

`B09-offre-photos`, `B09-offre-photo-ouverte` and `M05-photo-ouverte`, built from components: the Lab has no photo to show
(T71), so its boxes show their labels and the open one says « Photo non disponible ». `M05-detail` and the answer pages gain
the line under the photo.

## Tests

`tests/photos.test.tsx`, over the app's own pages, each case on the buyer's and on the shop's: the small one with the page
and the whole one only once it's opened; no small copy; the page read again; an address that ended; the next answer, and the
network back; one that never answers; « Réessayer », and how often the page is read; Android's back; another photo in its
place; what's shown and said while it loads, when it can't be, and when it's there; the focus back; and
nothing in the phone's storage or in what a screen reader hears. Then the larger view, and an offer declined.

## After the reviews

A fresh reviewer planted 32 faults and found nothing to fix for privacy, and one thing to fix before merging: « Chargement… »
was drawn under the image's own background, so nobody would have seen it. Its other points, all taken: the open photo was
hardly larger than the small one; an address kept until a minute before its end could end before it was used, and « Réessayer »
kept the old one, so a photo now holds its own address instead of the page's answers keeping them; a small photo wasn't tried
again when the network came back; what a screen reader hears; and seven faults no test had noticed.

A second fresh reviewer looked at privacy and at a weak network, on the new code. Nothing to fix for privacy: another account,
branch, request or offer, an answer that refuses, and a session's end all leave nothing of a photo. Two points on the network,
both taken: a try could be lost when the network came back quickly, or started over by the next answer; and a photo that never
answers had no way out. Smaller ones: the middle for a screen reader's press, the room for « Fermer » above an iPhone's bar, and
the whole photo again after « Réessayer ». Twelve of its faults had no test; 24 were planted again on the final code.

## Not here

- **A photo is still sent as the phone took it.** Making it smaller first needs a package the app doesn't have
  (`expo-image-manipulator`), so the founder's yes. It's the shop's upload that would gain, not the buyer's page.
- **A link opened while a photo is open.** Every sheet of the app stays over the page a link opens. To look at when links and
  pushes arrive, in Stage 5.
- **Two fingers to enlarge.** Android needs a gesture package for it. A press does it, as ux §03 asks.
