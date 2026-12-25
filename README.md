# Signateur Image

Application Android pour signer une photo, ou tout un lot, en une fois.

- **Signature** : dessinée au doigt, écrite (8 styles), ou tirée d'une image. Le fond d'un logo ou d'une signature photographiée sur papier peut être enlevé.
- **Lot** : sélection multiple, dossier entier, ou « Partager » depuis la galerie.
- **Réglages** : position, marge, taille, inclinaison, opacité, couleur, ombre ; pour toutes les photos ou pour une seule.
- **Résultat** : copies dans l'album « Signateur Image », en dimensions d'origine ou réduites. Les originaux ne sont jamais modifiés.
- **Vie privée** : l'application n'a pas l'accès à Internet. La position GPS n'est pas recopiée sur les photos JPEG signées.

Android 8 ou plus. Sur PC, ouvrir `web/index.html` dans Chrome ou Edge donne les mêmes outils, avec un `.zip` en sortie.

## Organisation

| Dossier | Contenu |
|---|---|
| `web/` | Interface : `core.js` (calcul et dessin), `app.js` (écrans), `web.js` (mode PC) |
| `src/` | Android : `Engine.java` (signature en pleine résolution), `MainActivity.java` |
| `tests/` | `interface.py` (parcours complet dans Chrome), `OrientTest.java` (rotation des photos) |

## Compiler

`./build.sh` produit `build/Signateur-Image.apk` ; GitHub Actions fait de même à chaque envoi sur `main`.

La clé de signature n'est **pas** dans le dépôt, qui est public. Pour que les APK de GitHub puissent mettre à jour l'application déjà installée, ajouter les secrets `CLE_BASE64` (le fichier `.p12` en base64) et `CLE_MDP`. Sans eux, l'APK est signé par une clé temporaire.

Polices : Instrument Sans, Great Vibes, Allura, Sacramento, Dancing Script, Caveat, Pacifico (licence SIL OFL, voir `web/fonts/`).
