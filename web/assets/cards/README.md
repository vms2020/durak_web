# Card artwork

The project includes 36 locally stored SVG card faces and one SVG card back. The
browser renders the SVG files directly. The Android project uses 2x PNG exports
stored in `android/app/src/main/res/drawable-nodpi/`.

The illustrations are original editable vector artwork drawn for this project,
using the examples' visual language: portrait-oriented white cards, inset
borders, corner indices, large suit pips, Russian face-card initials, and
mirror-composed court portraits.

## Visual references

The design was guided by the Atlasnye deck examples by Dmitry Fomin:

- [Atlas deck 7 of spades](https://commons.wikimedia.org/wiki/File:Atlas_deck_7_of_spades.svg)
- [Atlas deck jack of hearts](https://commons.wikimedia.org/wiki/File:Atlas_deck_jack_of_hearts.svg)

Both reference files are published under CC0 1.0. This project does not bundle
the original SVG files; the included artwork is a new editable vector rendition
based on their layout and visual characteristics.

## Regenerate assets

From the project root:

```bash
python -m pip install -r tools/requirements.txt
python tools/generate_cards.py
```

The script writes SVG source files to this directory and matching PNG drawables
to the Android resource directory.
