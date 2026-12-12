# Dossier de chantier – application

Application web installable (PWA) : travaux à cocher, photos commentées, signature du client, PDF et envoi par mail.
Fonctionne sur iPhone, Android et PC, aussi hors connexion. Les dossiers et photos restent enregistrés sur l'appareil.

## Mise en ligne sur GitHub Pages (une seule fois)

1. Créer un compte gratuit sur https://github.com (si besoin).
2. **New repository** → nom : `dossier-chantier` → **Public** → **Create repository**.
3. Sur la page du dépôt : **uploading an existing file** (ou **Add file → Upload files**).
4. Glisser **tout le contenu** du dossier décompressé (fichiers `index.html`, `app.js`, … et les dossiers `fonts`, `icons`, `lib`) → **Commit changes**.
5. **Settings → Pages** → Source : **Deploy from a branch** → Branch : **main** / **(root)** → **Save**.
6. Après 1 à 2 minutes, l'adresse s'affiche en haut de la page Pages :
   `https://VOTRE-NOM.github.io/dossier-chantier/`

## Installer sur l'iPhone

Ouvrir l'adresse dans **Safari** → **Partager** → **Sur l'écran d'accueil**.
L'icône « Chantier » ouvre l'application en plein écran, même sans réseau.

Sur PC (Chrome / Edge) : icône d'installation dans la barre d'adresse.

## Mettre à jour l'application

1. Remplacer les fichiers modifiés sur GitHub (**Add file → Upload files**).
2. Dans `sw.js`, augmenter le numéro `VERSION` (ex. `chantier-v1.0.1`).
3. Les appareils affichent « Nouvelle version disponible → Mettre à jour ».

## Sauvegarde de l'historique

Dans « Mes dossiers » → **Exporter une sauvegarde** : un fichier `.json` avec tous les dossiers, photos et points de contrôle personnels.
À ranger dans iCloud Drive, OneDrive ou par mail. **Importer une sauvegarde** sur un nouvel appareil pour tout retrouver (les dossiers déjà présents ne sont pas dupliqués).
Un rappel s'affiche si la dernière sauvegarde date de plus de 30 jours.

## À savoir

- Les dossiers sont enregistrés **sur l'appareil** (pas de serveur). Archiver les PDF envoyés.
- Supprimer l'app de l'écran d'accueil ou effacer les données de Safari efface les dossiers.
- Un dépôt **Public** rend le code visible (pas les dossiers, qui restent sur les appareils).
