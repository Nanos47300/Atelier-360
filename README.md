# Atelier 360

Projet indépendant d'Atelier 3D. Interface originale de CAO en français, inspirée des principes usuels des logiciels paramétriques, sans code ni ressources propriétaires Autodesk.

## Démarrage

Node.js 22, `npm install`, puis `npm run dev`. `npm run build` génère le site statique dans dist. Les tests de navigateur sont lancés par `npm test` après installation de Chromium Playwright.

## Architecture

- Replicad 1.2.1 / OpenCascade.js 1.2.1 : noyau BRep WebAssembly (MIT / LGPL-2.1).
- Three.js : affichage WebGL et sélection des faces/arêtes.
- Historique JSON versionné, recalcul des opérations. Le repérage des arêtes utilise un index topologique et une signature géométrique : un changement ambigu est refusé.
- Première version : un corps, esquisses rectangulaires et circulaires cotées, extrusion ajout/retrait, congés et chanfreins, export STEP/STL.
- À venir : solveur de contraintes, multi-corps, assemblages, tôlerie, DXF, PWA hors ligne. Pas de promesse de compatibilité Fusion.

Sources et licences : https://github.com/sgenoud/replicad ; https://github.com/sgenoud/replicad/tree/main/packages/replicad-opencascadejs ; https://github.com/mrdoob/three.js . OpenCascade est fourni par la distribution npm replicad-opencascadejs, avec son code source et ses instructions de reconstruction en amont. Voir les notices de licence incluses dans les paquets.
