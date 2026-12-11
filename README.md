# peepeedefence

This project contains the Peepeedef userscript for Tribal Wars 2. It gathers and displays statistical information about defensive units and village resources.

## Installation (Violentmonkey)

1. Install and enable Violentmonkey in your browser.
2. Open the stable installation link:
   [Install Peepeedef](https://raw.githubusercontent.com/Cody-Milfield/peepeedefence/main/Peepeedef.user.js)
3. Confirm the installation in Violentmonkey.
4. Open or reload Tribal Wars 2.

## Updates

The installed script uses the stable `Peepeedef.user.js` address for update checks and downloads. New releases should update this file and increase the `@version` value in its userscript metadata.

## Source files

- `Peepeedef.user.js` — stable installation and update endpoint.
- `Peepeedef_1.7.0.js` — versioned source snapshot (Discord attack notifications).
- `Peepeedef_1.7.0.txt` — readable text copy.
- `Peepeedef_1.6.10.js` and `.txt` — previous release source.

The script is informational: it reads game data and displays statistics; it does not issue game commands or automate gameplay.


## Version 1.7.0 — Discord DEF

The Discord DEF tab accepts a Discord channel webhook URL supplied by the server administrator. When enabled, Peepeedef checks incoming attack commands while Tribal Wars 2 is open and sends notifications for newly detected attacks. The webhook URL is stored locally in the browser; treat it as a secret. Existing incoming attacks are recorded as the initial baseline and are not sent retroactively.
