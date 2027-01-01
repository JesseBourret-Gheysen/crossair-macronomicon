# Crossair Macronomicon

Programs the 12 side buttons of a Corsair Scimitar RGB Elite (USB 1b1c:1be3). The macros are stored on the mouse, so
they work on any computer without this app or iCUE. You only need the app to change them.

## Start it

Download it from the [releases page](https://github.com/JesseBourret-Gheysen/crossair-macronomicon/releases/latest).
**The Linux and Mac versions are untested:** they have been built but never run.

| Computer | File | How |
|---|---|---|
| Windows | `CrossairMacronomicon-Windows.zip` | Unzip, open `Crossair Macronomicon.exe`. Windows may warn about an unknown publisher: More info, Run anyway. |
| Linux (x64), untested | `CrossairMacronomicon-Linux.tar.gz` | Unpack, run `./start.sh`. The first time, Linux needs the USB permission below. |
| Mac (M1 or newer), untested | `CrossairMacronomicon-Mac-AppleSilicon.zip` | See the Mac step below. |
| Mac (Intel), untested | `CrossairMacronomicon-Mac-Intel.zip` | See the Mac step below. |
| Any, with Chrome or Edge | `CrossairMacronomicon.html` | Open the file in the browser. Nothing to install. |

**Mac:** the app isn't signed by a registered developer. After unzipping, run this once in Terminal, in the folder with the app:

    codesign --force --deep --sign - "Crossair Macronomicon.app" && xattr -cr "Crossair Macronomicon.app"

**Linux:** allow access to the mouse once, then replug it:

    echo 'KERNEL=="hidraw*", ATTRS{idVendor}=="1b1c", ATTRS{idProduct}=="1be3", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/60-scimitar.rules && sudo udevadm control --reload && sudo udevadm trigger

## Use it

1. Connect the mouse. If it already has macros, let the app copy them into the library.
2. A new library starts with common shortcuts (copy, paste, undo and so on) and media controls. **Add common macros** brings
   back any you don't have. Media controls haven't been tested on a real mouse yet.
   Click an empty slot to make your own. The library holds 100.
3. Click a macro, then the side buttons it should go on. Drag and drop works too.
4. Under **On the mouse**, choose which loadout goes in each of the mouse's three onboard profiles.
5. **Write to mouse** shows what will change and asks first. **Undo last write** puts the old buttons back.

Empty buttons send their factory key. Symbols come out right only on computers with a US keyboard layout. F13 to F24
aren't offered because this mouse can't send them. Don't store passwords: the text isn't encrypted.

## The button chart

Choose the type **Button chart** when making a macro and put it on any side button. Pressing it types a grid, 4 wide and
3 tall, of what buttons 1 to 12 do: the macro's name, or its contents if it has no name. The text is made when you click
**Write to mouse**, so write again after changing or renaming macros. Every line ends with Enter, so use it in a text editor
rather than a chat box.

## Where the library is kept

Windows and Linux: `macronomicon-data` next to the program, so the whole folder can live on a USB stick. If that folder
is read-only, and on a Mac, it goes in your user folder; **Credits** shows the exact place. The HTML version keeps it in
the browser. Use **Export** and **Import** to move a library.
The app used to be called Macro Forge, then Corsair Macronomicon. On its first run it copies the library from there if it finds one.

## Change the code

`npm install`, then `npm test`, `npm start`. `npm run package` needs Python and the official Electron zips in `electron-zips`.
The art is one encrypted file, `src/assets/art.bin`; `build/prepare_assets.py` says how to change it.
Words used in the code: `GLOSSARY.md`. Mouse format: `docs/mouse-format.md`. Artwork credits: `ATTRIBUTION.md`.
