#!/usr/bin/env python3
"""Generate the Durak card deck as editable SVGs and Android PNG drawables.

The illustrations are original vector artwork inspired by the visual language of
traditional Atlasnye Russian playing cards. Requires cairosvg for PNG output:
    python -m pip install cairosvg
    python tools/generate_cards.py
"""
from __future__ import annotations

from pathlib import Path
import re
import cairosvg

ROOT = Path(__file__).resolve().parents[1]
WEB_OUT = ROOT / "web" / "assets" / "cards"
ANDROID_OUT = ROOT / "android" / "app" / "src" / "main" / "res" / "drawable-nodpi"
WIDTH, HEIGHT = 360, 540

SUITS = {
    "spades": {"symbol": "♠", "ink": "#15171c", "accent": "#273b68", "accent2": "#a8b7d5", "warm": "#d9a84f"},
    "hearts": {"symbol": "♥", "ink": "#df304e", "accent": "#b62240", "accent2": "#f27a83", "warm": "#eab052"},
    "diamonds": {"symbol": "♦", "ink": "#df304e", "accent": "#b64032", "accent2": "#e98245", "warm": "#efc55a"},
    "clubs": {"symbol": "♣", "ink": "#17191e", "accent": "#176d5c", "accent2": "#7caa88", "warm": "#e8b650"},
}
SUIT_ORDER = ["spades", "hearts", "diamonds", "clubs"]
NUMBER_RANKS = ["6", "7", "8", "9", "10"]
FACE_RANKS = ["J", "Q", "K"]

PIP_ROWS = {
    "6": [2, 2, 2],
    "7": [2, 2, 1, 2],
    "8": [2, 2, 2, 2],
    "9": [2, 2, 1, 2, 2],
    "10": [2, 2, 2, 2, 2],
    "A": [1],
}
RANK_LABEL = {"J": "В", "Q": "Д", "K": "К", "A": "Т"}
RANK_ASSET = {"J": "jack", "Q": "queen", "K": "king", "A": "ace"}


def suit_shape(suit: str) -> str:
    """Return a bold, custom suit silhouette centered at (0, 0)."""
    if suit == "spades":
        return '<path d="M0 -43 C-16 -21 -43 2 -43 26 C-43 48 -17 55 -2 34 L0 25 C3 36 18 55 37 45 C58 33 31 0 0 -43 Z M0 25 C-5 45 -13 57 -22 68 L22 68 C13 57 5 45 0 25 Z"/>'
    if suit == "hearts":
        return '<path d="M0 50 C-13 36 -49 8 -49 -17 C-49 -47 -11 -53 0 -20 C11 -53 49 -47 49 -17 C49 8 13 36 0 50 Z"/>'
    if suit == "diamonds":
        return '<path d="M0 -56 C14 -31 36 -5 48 0 C34 15 14 39 0 57 C-14 39 -34 15 -48 0 C-34 -5 -14 -31 0 -56 Z"/>'
    return '<g><circle cx="0" cy="-25" r="27"/><circle cx="-28" cy="10" r="27"/><circle cx="28" cy="10" r="27"/><path d="M0 14 C-4 35 -13 50 -22 62 L22 62 C13 50 4 35 0 14 Z"/></g>'


def pip_svg(suit: str, x: float, y: float, scale: float = 0.68, rotate: bool = False) -> str:
    angle = 180 if rotate else 0
    return (
        f'<g transform="translate({x:.1f} {y:.1f}) rotate({angle}) scale({scale:.3f})" '
        f'fill="{SUITS[suit]["ink"]}">{suit_shape(suit)}</g>'
    )


def corner_index(rank: str, suit: str, top: bool = True) -> str:
    label = RANK_LABEL.get(rank, rank)
    transform = "" if top else " transform=\"rotate(180 180 270)\""
    # Define both indices in the same top-left coordinate system; the lower
    # index is then rotated around the card centre into the bottom-right corner.
    x = 22
    y = 55
    symbol_y = 94
    # Keep a clear index hierarchy: value, then a small matching suit emblem.
    return (
        f'<g{transform} fill="{SUITS[suit]["ink"]}">'
        f'<text x="{x}" y="{y}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" '
        f'font-size="43" font-weight="700">{label}</text>'
        f'<g transform="translate({x} {symbol_y}) scale(0.22)" fill="{SUITS[suit]["ink"]}">{suit_shape(suit)}</g>'
        '</g>'
    )


def base_card() -> str:
    return '''<rect x="1.5" y="1.5" width="357" height="537" rx="25" fill="#fff" stroke="#202126" stroke-width="2.4"/>'''


def number_card(rank: str, suit: str) -> str:
    rows = PIP_ROWS[rank]
    # Leave the index areas clear and distribute the pips on a calm, symmetric grid.
    row_positions = {
        "6": [145, 270, 395],
        "7": [105, 210, 270, 435],
        "8": [112, 217, 323, 428],
        "9": [90, 180, 270, 360, 450],
        "10": [88, 179, 270, 361, 452],
        "A": [270],
    }
    y_values = row_positions[rank]
    pips = []
    for row_i, (count, y) in enumerate(zip(rows, y_values)):
        xs = [180] if count == 1 else [112, 248]
        upside_down = y > 285
        for x in xs:
            pips.append(pip_svg(suit, x, y, scale=0.64 if rank == "10" else 0.70, rotate=upside_down))
    # Thin inset frame is characteristic of the printed, traditional style.
    frame = '<rect x="24" y="24" width="312" height="492" rx="13" fill="none" stroke="#e5e5e5" stroke-width="1.1"/>'
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 360 540" role="img" aria-label="{rank} {SUITS[suit]["symbol"]}">'
        '<rect width="360" height="540" fill="#fff"/>' + base_card() + frame
        + corner_index(rank, suit, True) + corner_index(rank, suit, False)
        + ''.join(pips) + '</svg>'
    )


def figure_group(rank: str, suit: str) -> str:
    palette = SUITS[suit]
    robe, trim, gold = palette["accent"], palette["accent2"], palette["warm"]
    is_queen = rank == "Q"
    is_king = rank == "K"
    hair = "#8a5129" if suit in ("hearts", "diamonds") else "#422d29"
    skin = "#f2b18d"
    beard = (
        '<path d="M150 122 Q180 160 210 122 L203 154 Q180 180 157 154 Z" fill="#6b3926" stroke="#242027" stroke-width="3"/>'
        if is_king else ('<path d="M151 123 Q180 145 209 123 Q204 139 180 143 Q156 139 151 123Z" fill="#73422b" stroke="#242027" stroke-width="2"/>' if not is_queen else '')
    )
    if is_queen:
        headwear = (
            f'<path d="M139 76 L149 47 L165 62 L180 35 L195 62 L211 47 L221 78 Z" '
            f'fill="{gold}" stroke="#242027" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M145 77 Q180 58 215 77 L211 91 Q180 78 149 91Z" fill="{robe}" stroke="#242027" stroke-width="3"/>'
        )
    elif is_king:
        headwear = (
            f'<path d="M139 78 L145 45 L166 61 L180 31 L196 61 L216 44 L221 78 Z" '
            f'fill="{gold}" stroke="#242027" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M144 77 Q180 65 216 77 L212 91 L148 91Z" fill="{trim}" stroke="#242027" stroke-width="3"/>'
        )
    else:
        headwear = (
            f'<path d="M137 79 Q133 43 168 39 Q210 35 222 78 Q194 66 168 72 Q150 75 137 79Z" '
            f'fill="{robe}" stroke="#242027" stroke-width="4"/>'
            f'<path d="M203 55 Q235 35 239 11 Q252 44 221 77" fill="{gold}" stroke="#242027" stroke-width="3"/>'
        )
    hair_shape = (
        f'<path d="M143 80 Q124 81 127 122 Q119 158 143 178 L156 159 L151 113Z" fill="{hair}" stroke="#242027" stroke-width="3"/>'
        f'<path d="M217 80 Q236 81 233 122 Q241 158 217 178 L204 159 L209 113Z" fill="{hair}" stroke="#242027" stroke-width="3"/>'
    )
    # A mirror-composed half portrait: coat, shield, weapon, and a richly trimmed tunic.
    return f'''
    <g stroke="#25232a" stroke-linejoin="round" stroke-linecap="round">
      <path d="M45 262 Q50 183 98 155 L141 142 L219 142 L262 155 Q310 183 315 262Z" fill="{robe}" stroke-width="4"/>
      <path d="M74 180 Q112 157 135 171 L119 260 L52 260Z" fill="{trim}" stroke-width="4"/>
      <path d="M286 180 Q248 157 225 171 L241 260 L308 260Z" fill="{trim}" stroke-width="4"/>
      <path d="M132 145 L180 173 L228 145 L243 260 L117 260Z" fill="{robe}" stroke-width="4"/>
      <path d="M158 150 L180 174 L202 150 L214 260 L146 260Z" fill="#ba293d" stroke-width="3"/>
      <path d="M166 166 L194 166 L199 260 L161 260Z" fill="#e9c15c" stroke-width="2"/>
      <g fill="{gold}" stroke-width="2">{''.join(f'<circle cx="180" cy="{y}" r="5"/>' for y in (184,208,232))}</g>
      <path d="M102 172 Q134 196 155 242 L141 256 Q115 223 87 204Z" fill="#d13c40" stroke-width="4"/>
      <path d="M258 171 Q230 202 205 244 L220 258 Q251 225 281 200Z" fill="#d13c40" stroke-width="4"/>
      <path d="M90 160 Q111 138 139 146 L152 170 Q121 183 99 205Z" fill="{gold}" stroke-width="3"/>
      <path d="M270 160 Q249 138 221 146 L208 170 Q239 183 261 205Z" fill="{gold}" stroke-width="3"/>
      <path d="M145 119 Q180 101 215 119 L210 151 Q180 165 150 151Z" fill="{skin}" stroke-width="3"/>
      {hair_shape}
      <ellipse cx="180" cy="103" rx="39" ry="49" fill="{skin}" stroke-width="4"/>
      <path d="M143 99 Q145 57 181 60 Q215 61 217 101 Q199 86 180 84 Q161 86 143 99Z" fill="{hair}" stroke-width="3"/>
      {headwear}
      <path d="M160 103 Q168 98 174 103 M186 103 Q194 98 201 103" fill="none" stroke="#29232a" stroke-width="3"/>
      <circle cx="168" cy="108" r="3" fill="#25232a" stroke="none"/><circle cx="193" cy="108" r="3" fill="#25232a" stroke="none"/>
      <path d="M180 108 L176 124 L184 125" fill="none" stroke="#8c554a" stroke-width="2.5"/>
      <path d="M167 135 Q180 141 194 134" fill="none" stroke="#9e4c4c" stroke-width="2.5"/>
      {beard}
      <path d="M153 149 Q180 169 207 149 L195 178 L165 178Z" fill="#f7e6c8" stroke-width="3"/>
      <path d="M180 177 L180 250" fill="none" stroke="{gold}" stroke-width="4"/>
      <path d="M40 198 Q72 173 101 197 L92 249 Q67 269 43 247Z" fill="#d6d4d0" stroke-width="5"/>
      <path d="M46 205 Q70 187 95 205 L87 242 Q68 254 50 241Z" fill="none" stroke="{gold}" stroke-width="5"/>
      <path d="M285 254 L300 107 L309 107 L296 254Z" fill="#c9d7e8" stroke-width="3"/>
      <path d="M305 106 L314 82 L322 109Z" fill="{gold}" stroke-width="2"/>
      <path d="M289 176 L310 176" stroke="{gold}" stroke-width="3"/>
      <path d="M111 258 L249 258" stroke="{gold}" stroke-width="5"/>
    </g>'''


def court_card(rank: str, suit: str) -> str:
    palette = SUITS[suit]
    label = RANK_LABEL[rank]
    symbol = palette["symbol"]
    # A clean inner frame, central split, double-headed figure, and small suit ornaments.
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 360 540" role="img" aria-label="{label} {symbol}">
      <rect width="360" height="540" fill="#fff"/>{base_card()}
      <rect x="39" y="35" width="282" height="470" fill="#f9f3e5" stroke="#1f2025" stroke-width="3"/>
      <path d="M43 270 H317" stroke="#1f2025" stroke-width="3"/>
      <path d="M49 42 H311 M49 498 H311" stroke="{palette['ink']}" stroke-width="2"/>
      <path d="M51 46 Q180 21 309 46 M51 494 Q180 519 309 494" fill="none" stroke="{palette['warm']}" stroke-width="3"/>
      <g opacity=".18" fill="{palette['accent2']}">
        <path d="M55 55 Q90 84 55 115 Q90 146 55 177 Q90 208 55 239 L65 239 L65 55Z"/>
        <path d="M305 55 Q270 84 305 115 Q270 146 305 177 Q270 208 305 239 L295 239 L295 55Z"/>
      </g>
      <g>{figure_group(rank, suit)}</g>
      <g transform="translate(360 540) rotate(180)">{figure_group(rank, suit)}</g>
      <rect x="39" y="35" width="282" height="470" fill="none" stroke="#25232a" stroke-width="3"/>
      {corner_index(rank, suit, True)}{corner_index(rank, suit, False)}
      <g fill="{palette['warm']}" stroke="#28252a" stroke-width="1.2">
        <circle cx="180" cy="25" r="6"/><circle cx="180" cy="515" r="6"/>
      </g>
      </svg>'''


def ace_card(suit: str) -> str:
    # The ace gets a single oversized ornamental emblem, like the classic atlas layout.
    palette = SUITS[suit]
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 360 540" role="img" aria-label="Т {palette['symbol']}">
      <rect width="360" height="540" fill="#fff"/>{base_card()}
      <rect x="24" y="24" width="312" height="492" rx="13" fill="none" stroke="#e5e5e5" stroke-width="1.1"/>
      {corner_index('A', suit, True)}{corner_index('A', suit, False)}
      {pip_svg(suit, 180, 270, scale=1.6)}
      <circle cx="180" cy="270" r="96" fill="none" stroke="{palette['warm']}" stroke-width="3" opacity=".6"/>
    </svg>'''


def card_back() -> str:
    return '''<svg xmlns="http://www.w3.org/2000/svg" width="360" height="540" viewBox="0 0 360 540" role="img" aria-label="Рубашка карты">
      <rect width="360" height="540" rx="24" fill="#fff"/>
      <rect x="9" y="9" width="342" height="522" rx="17" fill="#bd2948" stroke="#f4e6e8" stroke-width="7"/>
      <rect x="22" y="22" width="316" height="496" rx="10" fill="none" stroke="#f8dce1" stroke-width="2"/>
      <defs>
        <pattern id="weave" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0 V12 M6 0 V12" stroke="#f7cbd3" stroke-width="1.4" opacity=".9"/>
          <path d="M0 3 H12 M0 9 H12" stroke="#7e1730" stroke-width="1" opacity=".55"/>
        </pattern>
        <pattern id="cross" width="34" height="34" patternUnits="userSpaceOnUse">
          <path d="M17 1 L33 17 L17 33 L1 17Z" fill="none" stroke="#f8dce1" stroke-width="1.2"/>
          <circle cx="17" cy="17" r="4" fill="#f8dce1"/>
        </pattern>
      </defs>
      <rect x="29" y="29" width="302" height="482" rx="5" fill="url(#weave)"/>
      <rect x="43" y="43" width="274" height="454" fill="url(#cross)" opacity=".8"/>
      <g transform="translate(180 270)" fill="none" stroke="#ffe8ed" stroke-width="3">
        <path d="M0 -120 C35 -60 78 -35 120 0 C78 35 35 60 0 120 C-35 60 -78 35 -120 0 C-78 -35 -35 -60 0 -120Z"/>
        <path d="M0 -91 C27 -42 57 -25 91 0 C57 25 27 42 0 91 C-27 42 -57 25 -91 0 C-57 -25 -27 -42 0 -91Z"/>
        <circle r="49"/><circle r="27"/><path d="M0 -48 V48 M-48 0 H48 M-34 -34 L34 34 M-34 34 L34 -34"/>
      </g>
      <g fill="#fce4e8" stroke="#8f1d37" stroke-width="1.4">
        <path d="M180 76 L199 95 L180 114 L161 95Z"/><path d="M180 426 L199 445 L180 464 L161 445Z"/>
        <path d="M74 270 L93 289 L74 308 L55 289Z"/><path d="M286 270 L305 289 L286 308 L267 289Z"/>
      </g>
    </svg>'''


def write_card(name: str, svg_text: str) -> None:
    WEB_OUT.mkdir(parents=True, exist_ok=True)
    ANDROID_OUT.mkdir(parents=True, exist_ok=True)
    svg_path = WEB_OUT / f"{name}.svg"
    png_path = ANDROID_OUT / f"card_{name}.png"
    svg_path.write_text(svg_text, encoding="utf-8")
    cairosvg.svg2png(bytestring=svg_text.encode("utf-8"), write_to=str(png_path), output_width=720, output_height=1080)


def main() -> None:
    for suit in SUIT_ORDER:
        for rank in NUMBER_RANKS:
            write_card(f"{rank}_{suit}", number_card(rank, suit))
        write_card(f"ace_{suit}", ace_card(suit))
        for rank in FACE_RANKS:
            write_card(f"{RANK_ASSET[rank]}_{suit}", court_card(rank, suit))
    write_card("back", card_back())
    print(f"Generated 36 card faces + card back in {WEB_OUT} and {ANDROID_OUT}")


if __name__ == "__main__":
    main()
