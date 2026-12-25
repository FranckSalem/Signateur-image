# Signateur Image

Application Android pour poser logos, textes et codes QR sur une photo, ou sur tout un lot, en une fois.

- **Éléments** : logo ou image (un ou plusieurs, fond uni effaçable), bandeau « logo, trait, titre », texte, code QR, trait. Autant qu'on veut, chacun à sa place.
- **Réglages** : glisser au doigt, pincer pour agrandir ou incliner, alignement automatique, marge, opacité, couleur, ombre ; pour toutes les photos ou pour une seule.
- **Modèles** : un habillage complet se garde sous un nom et se repose en un geste.
- **Lot** : sélection multiple, dossier entier, ou « Partager » depuis la galerie.
- **Résultat** : copies dans l'album « Signateur Image », en dimensions d'origine ou réduites. Les originaux ne sont jamais modifiés.
- **Vie privée** : l'application n'a pas l'accès à Internet. La position GPS n'est pas recopiée sur les copies JPEG.

Android 8 ou plus. Sur PC, ouvrir `web/index.html` dans Chrome ou Edge donne les mêmes outils, avec un `.zip` en sortie.

## Organisation

| Dossier | Contenu |
|---|---|
| `web/` | Interface : `core.js` (calcul et dessin), `make.js` (fabrication des éléments), `app.js` (écrans), `web.js` (mode PC) |
| `src/` | Android : `Engine.java` (rendu en pleine résolution), `MainActivity.java` |
| `tests/` | `interface.py` (parcours complet dans Chrome), `OrientTest.java` (rotation des photos) |

## Compiler

`./build.sh` produit `build/Signateur-Image.apk` ; GitHub Actions fait de même à chaque envoi sur `main`.

La clé de signature n'est **pas** dans le dépôt, qui est public. Pour que les APK de GitHub puissent mettre à jour l'application déjà installée, ajouter les secrets `CLE_BASE64` (le fichier `.p12` en base64) et `CLE_MDP`. Sans eux, l'APK est signé par une clé temporaire.

Polices : Instrument Sans, Poppins, Bebas Neue, Anton, Great Vibes, Allura, Dancing Script, Pacifico (licence SIL OFL, voir `web/fonts/`). Codes QR : qrcode-generator de Kazuhiko Arase (licence MIT).
