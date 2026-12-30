# Countertops armory previews — original collection

All 33 transparent inventory artwork files are offline renders of the game's
own original, decorative arcade prop geometry and procedural materials from
`src/view-skins.ts` and `src/arena-props.ts`. No externally sourced held-item
models or artwork are used. Camera framing and lighting serve inventory
readability only. The dual sidearms show two instances of the actual same
game art, staged together in the studio view; fake flash deliberately uses the
identical preview as flash.

Reproduce the complete catalogue from the current source checkout:

```sh
CHROMIUM=/path/to/chromium node tools/bake-armory-icons.mjs --all
```

The offline studio is loaded through a local Vite server, checks all visible
geometry and transparent 256 × 128 WebP files, and writes previews only after
the entire requested list renders successfully. It is not a game feature and
is not included in the production site. No visual sources are fetched.
