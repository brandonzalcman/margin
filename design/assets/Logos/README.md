# Logos

All marks are the D1 "voice to lines" mark on a 100-unit tile, rx 22.4.

- `margin-icon-dark.svg` — default app icon. Tile #0F1115, bars #F97316, lines #FFFFFF, AI line #7D8590.
- `margin-icon-light.svg` — light variant. White tile with a #E3E5E8 hairline, lines #0F1115, AI line #9AA1AC.
- `margin-icon-signal.svg` — orange tile for marketing only. Bars white, lines #0F1115, AI line #A9480E.
- `margin-icon-small.svg` — 29 px and below: heavier stroke (9), two lines.
- `margin-glyph-mono.svg` — no tile, single ink #0F1115, for the macOS menu bar and the iOS Lock Screen widget. Render as a template image so the system tints it.

Export the app icon at 1024×1024 from `margin-icon-dark.svg` (Xcode takes a single size). The wordmark has no SVG yet: set it in Manrope ExtraBold per the README and outline it before shipping.
