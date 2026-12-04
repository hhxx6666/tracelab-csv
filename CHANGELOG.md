# Changelog

## 0.2.0

Released from v0.2.0-rc.1 without code changes.

- Keep out-of-tolerance intervals in time order through a change of sign. Merge consecutive spans only while the deviation stays beyond the same tolerance bound in comparable data.
- Skip a configurable number of metadata lines before each CSV header. The offline report records the setting for each file.
- Break comparisons at sampling gaps, report comparable time separately, and calculate time-weighted RMSE over comparable time.
- Add two measured Tektronix CSV excerpts and the exported offline example report. [How to reproduce the comparison](samples/tektronix-mdo3024/README.md)

Open `index.html` in a modern browser for the application. With Node.js 22 or later, run `node --test` for the comparison core and documented reference data.
