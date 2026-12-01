# Third-party Notices — IronVault

IronVault is built upon and improves the open-source training engine of **openGym** (Copyright (C) 2026 Duarte Santos), licensed under the **GNU AGPL v3.0** (see [LICENSE](LICENSE)).

## Exercise Media Exclusion

No proprietary exercise stills or animations (`catalogue/media/` by Gym visual) are included in IronVault.
Instead, IronVault renders dynamic anatomical muscle-activation diagrams and posture cards from MIT-licensed MuscleMap SVG geometry plus user-uploaded custom media.

## Body Diagram Geometry (MIT)

Muscle outlines in `packages/core/src/body-paths.js` are derived from **MuscleMap** by Melih Colpan, under the MIT License.

## Exercise Text Catalogue (MIT + AGPL v3.0)

Exercise entries marked `"textSource": "exercisedb"` originate from ExerciseDB v1 via `hasaneyldrm/exercises-dataset` (MIT License). Remaining descriptions, muscle-map weights, and translations are covered under AGPL v3.0.

## QR & Barcode Libraries

- `lean-qr` (MIT License)
- `jsqr` (Apache License 2.0)
- `@capacitor-mlkit/barcode-scanning` (Apache License 2.0)
