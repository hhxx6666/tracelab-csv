# Changelog

## 0.4.2

- Align epoch-scale time columns as offsets from the first sample instead of scaling each timestamp first: a base near `1.7e15 µs` no longer loses sub-sample spacing or inflates the gap tolerance. If the aligned range still exceeds numeric precision, parsing fails with `TIME_RANGE_PRECISION`.
- Guard trigger-edge interpolation when the two adjacent trigger samples sit near opposite extremes (for example `-1e308` and `1e308`): the midpoint fraction is computed with halved values so the trigger time stays finite and centred.
- Document that WeakGrid-GFM Lab's paired CSV export is recorded at 500 Hz (every 20th step of its 10 kHz solver).

## 0.4.1

- Localize failure messages as well as labels: every parse, alignment and comparison error now carries a stable `error.code` and an English `error.messageEn`, so the English interface no longer shows Chinese validation text. The default `error.message` stays Chinese, so existing callers and tests keep working.
- Re-render the error box when the language is switched, including when an error is already on screen.

## 0.4.0

- Bilingual interface and report: the top bar toggles ZH/EN (or append `?lang=en`), and every label, axis title, unit, gap table and chart legend in the exported offline HTML follows the selected language.
- Load the measured Tektronix MDO3024 rising-edge pair with one click, with the preset, preamble skip, signal unit and 2.5 V rising-edge trigger already filled in.
- Dropping CSVs now detects the instrument preset (Tektronix MDO/MSO, Keysight/Agilent InfiniiVision, Rigol DS/MSO, Saleae Logic 2) and applies its preamble and data-row skips — but only when every dropped file resolves to the same preset, so mixed drops cannot silently overwrite the mapping.

## 0.3.0

- Add built-in hardware instrument CSV presets (Tektronix MDO/MSO, Keysight/Agilent InfiniiVision, Rigol DS/MSO, Saleae Logic 2) with `skipDataRows`, preset `timeUnit` application, automatic unit reset when switching back to generic CSV, and preset/data-row recording in exported offline HTML reports.
- Cross-link the live app footer with RailTrace's interactive report previews and add a Format Support Issue Form.
- Add `npm run lint` and Biome static checks to CI, and add top-level `CHANGELOG.md` links in both READMEs.

## 0.2.0

Released from v0.2.0-rc.1 without code changes.

- Keep out-of-tolerance intervals in time order through a change of sign. Merge consecutive spans only while the deviation stays beyond the same tolerance bound in comparable data.
- Skip a configurable number of metadata lines before each CSV header. The offline report records the setting for each file.
- Break comparisons at sampling gaps, report comparable time separately, and calculate time-weighted RMSE over comparable time.
- Add two measured Tektronix CSV excerpts and the exported offline example report. [How to reproduce the comparison](samples/tektronix-mdo3024/README.md)

Open `index.html` in a modern browser for the application. With Node.js 22 or later, run `node --test` for the comparison core and documented reference data.
