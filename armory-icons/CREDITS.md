# Countertops armory previews — original collection

The transparent inventory icons are rendered from the game's 3D models in
`src/view-skins.ts`, `src/rifles.ts`, `src/compact.ts`, `src/shotguns.ts`,
`src/marksman.ts`, `tools/weapons.ts` and `src/arena-props.ts`. Weapon finishes
use [local CC0 surface scans](../third-party/finishes/CREDITS.md). The studio
stages both sidearms together for the pair. Both flash items share a preview.

To reproduce the full catalogue, run the following commands.

```sh
npm run assets
CHROMIUM=/path/to/chromium node tools/bake-armory-icons.mjs --all
```

The offline studio is loaded through a local Vite server, checks all visible
geometry and transparent 256 × 128 WebP files, and writes previews only after
the entire requested list renders successfully. It is not a game feature and
is not included in the production site. No visual sources are fetched.
