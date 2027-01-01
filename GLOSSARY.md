# Glossary

- **Macro**: one thing a button can do. Its kind is `keys` (held together), `text`, `sequence` (steps with waits), `media` or `chart`.
- **Button chart**: a macro that types what the 12 buttons of its loadout do. Its text is made when a plan is made, never stored.
- **Library**: up to 100 macros saved on the computer, plus the loadouts that use them.
- **Loadout**: a named choice of macros for the 12 side buttons. An empty slot means the factory key (1-9, 0, -, =).
- **Onboard profile**: one of the mouse's three stored button sets. The Profile button on the mouse switches between them.
- **Action file**: the bytes on the mouse that say what one button does. One button in one onboard profile has one.
- **Assignment list**: the file in each onboard profile that links buttons to action files and says how they run.
- **Snapshot**: what was read from the mouse: 3 onboard profiles of 12 buttons, plus storage numbers.
- **Plan**: what should be on the mouse: for each onboard profile, 12 action files, or nothing to leave that profile alone.
- **Transport**: carries 128-byte packets to and from a mouse. Adapters: WebHID (real) and the simulated mouse.
