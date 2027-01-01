# What the app writes to the mouse

Corsair Scimitar RGB Elite, USB 1b1c:1be3, firmware 1.2.21. Everything is little endian.

Status: **proven** = worked on the real mouse on 2026-12-30. **documented** = from others' notes, not proven here.

## Packets
128 bytes on HID collection 0xFF42 / 1: `08 command arguments`. The reply is `00 command status data`.
Commands: 01 set property, 02 get property, 05 close, 06 write (first packet of a hunk), 07 write (continued),
08 read, 09 file size, 0D open. Files longer than 512 bytes are sent as several hunks, each starting with 06,
and they append (**documented**; only files up to 200 bytes are proven). One file holds at most 4000 bytes (**documented**).

Properties: 03 mode (1 onboard, 2 host), 13 firmware, 3D total storage, 3E free storage. On 2026-12-31 the real mouse gave
0x100000 (1 MB) and 0xB3000 (716 KB). Both are whole multiples of 4096, so each file probably takes one 4096-byte block
whatever its size (a guess that fits the numbers). The app hides the numbers if the mouse refuses them.

## Files
- Onboard profiles 1-3 are files 7, 8, 9 (tag F11E). Bytes 6-7 name the assignment list.
- Assignment list (tag AC3D): from byte 4, entries of `u16 button, u16 modifiers, u16 action file, u16 option`.
  Side buttons 1-12 are 0105-0110. Option 0061 = while held, 0031 = once per press. (**proven**)
- Keys: `6e 07 01 00 00000000 count usages`. (**proven**)
- Media: `6e 07 03 00 00000000 u16 consumer usage`. (**documented**, never tested on this mouse)
- Text: `u16 03AC, u32 0, u16 length, 8 zero bytes, characters`. (**proven** with plain characters)
- Macro: `u16 30AC, u16 blocks, 12 zero bytes`, then 8-byte blocks of events: `01 key` press, `02 key` release,
  `0C u8` or `07 u16` wait in ms. An event never crosses a block edge. (**proven**)

After writing, mode 2 for 30 ms and then mode 1 makes the mouse use the new files. A 400 ms pause once made it
leave USB and lose them.

## Sources
- [m75tool](https://github.com/Kikbow/m75tool) (MIT, see ../../LICENSE-m75tool.txt): packets and profile files.
- [iCUE-Debloated protocol notes](https://github.com/greatgreatasset/iCUE-Debloated/blob/HEAD/docs/PROTOCOL.md): this exact mouse.
- Corsair Web Hub's public script: macro and text layouts. See ../../scimitar_experiments.py.
