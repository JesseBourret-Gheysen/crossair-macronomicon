# Attribution

| What | Where it is used | Author and source | Licence stated by the author |
|---|---|---|---|
| Raven Fantasy Icons (free set) | Macro pictures (`icons.png`), app icon | Clockwork Raven, https://clockworkraven.itch.io/raven-fantasy-icons | Free for personal use; commercial terms on the page |
| Basic Pixel Health Bar and Scroll Bar (Pixel UI pack 3) | `bar-*.png` (how full the mouse is), `glow-*.png` | BDragon1727, https://bdragon1727.itch.io/basic-pixel-health-bar-and-scroll-bar | Free for non-commercial use; don't resell or redistribute the pack |
| UI User Interface Mega Pack (UIBundleFree) | `frame-*.png`, `plate.png`, `sign.png`, `gem-*.png`, `button-*.png`, `slot*.png` | ToffeeCraft, https://toffeecraft.itch.io/ui-user-interface-mega-pack | Free version for personal use; don't resell or redistribute the pack |
| Pixelify Sans | Headings and buttons | Pixelify Sans Project Authors, https://github.com/eifetx/Pixelify-Sans | SIL Open Font License 1.1 |
| VT323 | Text | Peter Hull, https://fonts.google.com/specimen/VT323 | SIL Open Font License 1.1 |
| m75tool | Packet layout | XPookachu, https://github.com/Kikbow/m75tool | MIT, text in `LICENSE-m75tool.txt` |
| Electron | Desktop app shell | https://www.electronjs.org | MIT, text ships with each app |

Only the sprites the app uses are here, not the packs: 21 interface pieces and 128 of the Raven icons. They were cropped and
rearranged by `build/prepare_assets.py`; the artwork itself is unchanged. They are kept in one encrypted file,
`src/assets/art.bin`, so the repository has no loose copies to lift. The key is in `build/art.mjs`, because the build needs it, so
this discourages copying but doesn't prevent it. The app's own icon files and the screenshots in `docs` are not encrypted.
The art belongs to its artists. To use it in something else, get it from their pages above.

Corsair, Scimitar and iCUE are trademarks of Corsair. This project is not made or endorsed by Corsair.
