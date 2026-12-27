# DM vault

A private toolkit for running D&D 5e: campaigns written scene by scene on a map, notes pinned to exact paragraphs,
shops and other locations with stock, fights with initiative, HP and stat blocks,
party tracking (XP, levels, gold, inventory, what each character gained and where), house rules, notes, and lookup for
the free SRD monsters, spells and conditions (2014 and 2024 rules).

## Run it

Open `index.html` in a browser. There is nothing to install or build.

Opened this way, everything is saved in that browser only. Use Options, then "Download a backup".
**This repository is public, so don't commit your backups here**: they hold your whole campaign.
When the same files are published as a Claude artifact, the vault is saved to the artifact's private database instead.

## Files

- `app.js`: pages, map, party and lookup
- `store.js`: saving, to the artifact database or to browser storage
- `data/`: rulebook data, made by `tools/build-srd.py`

## Credits

This work includes material from the System Reference Documents 5.1 and 5.2.1 by Wizards of the Coast LLC, licensed
under the [Creative Commons Attribution 4.0 International License](https://creativecommons.org/licenses/by/4.0/legalcode).
The JSON it was reformatted from is the [5e-bits database](https://github.com/5e-bits/5e-database) (MIT licence).
