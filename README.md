# TraceLab · experiment data comparator

Drop in two CSVs, align both runs on the same trigger event, find the intervals that leave tolerance, and export a self-contained HTML report. Parsing and arithmetic happen in the browser — no upload, no build step.

[简体中文](README.zh-CN.md) · **[Live demo](https://hhxx6666.github.io/tracelab-csv/)** · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

![The motor sample aligned on its start command, with the out-of-tolerance interval marked in red](docs/screenshot.png)

## 30-second demo

1. Click **Load motor sample** (or **Load Tektronix sample** to inspect the measured MDO3024 rising-edge captures directly in your browser). Use the **EN / 中文** button in the top bar to switch UI and exported report language at any time (or append `?lang=en`). In the motor sample, the baseline run crosses the start command threshold at **1.2125 s** and the candidate run at **1.860 s**. The chart shifts both starts to **t = 0**.
2. Keep the absolute tolerance at **±50 rpm**. The candidate overshoots briefly after the start, and roughly **0.583–1.366 s** turns red. The interval lasts **0.782 s** with a peak deviation of about **+167.0 rpm**.
3. Click **Export HTML report** to download a report containing both charts, the out-of-tolerance intervals and the input parameters. Copy the file to another machine and it still opens.
4. To walk the real import flow, drag [baseline sample CSV](samples/motor-baseline.csv) and [candidate sample CSV](samples/motor-v2.csv) onto A and B, enter **50** as the tolerance, then swap in your own recordings.

Both samples are deterministically generated fixtures. The baseline is sampled every 25 ms, the candidate every 20 ms.

To compare two real oscilloscope captures, try the shared Tektronix rising-edge example with RailTrace. It includes source data, import settings, expected results, and a downloadable report. [Measured Tektronix example](samples/tektronix-mdo3024/README.md)

TraceLab CSV also opens paired 500 Hz `GFM` (baseline) and `GFL` (candidate) CSV exports from [WeakGrid-GFM Lab](https://github.com/hhxx6666/weak-grid-lab) (recorded every 20th step of its 10 kHz solver) without manual column mapping (`time_s` and `trigger_event` are detected automatically).

## CSV format and trigger settings

Use UTF-8 CSV with unique column names on the header row. Commas, semicolons and tabs are supported, as are quoted fields.

```csv
time_s,start_cmd,speed_rpm
0.000,0,0
0.025,0,0
0.050,1,105
0.075,1,284
```

- The two files may use different column names and may each be in **seconds (`s`), milliseconds (`ms`), microseconds (`us`), or nanoseconds (`ns`)**. The time column must increase strictly and the selected columns must hold finite numbers. Both signals should share the same unit. Each file is limited to 10 MiB.
- Dropping a **Tektronix MDO/MSO**, **Keysight/Agilent InfiniiVision**, **Rigol DS/MSO**, or **Saleae Logic 2** CSV automatically detects the instrument preset and fills its preamble/units row skips and signal unit. You can also switch presets manually under **Column mapping and trigger**.
- If a device writes metadata before the header or a units row immediately after it, set the **preamble rows to skip** (`skipRows`) and **data rows to skip** (`skipDataRows`) for A and B independently under **Column mapping and trigger**. Both default to zero and are recorded in the exported HTML report.
- Pick the time, trigger and signal columns for each file under **Column mapping and trigger**. A rising edge goes from below the threshold to the threshold or above; a falling edge is the reverse. The trigger time is resolved by linear interpolation. You can choose the n-th crossing, or align on the **first sample** instead.
- An interval longer than **Maximum sample interval (ms)** is a gap. By default, the threshold is five times the median interval of each file, using the smaller middle interval for an even count. Set it explicitly for sparse or deliberately irregular recordings. Alignment stops with an error if the selected observed trigger crossing lies in a gap.
- The curves break in any gap within the overlap. The report lists each recording's gaps and the total comparable time, counting overlapping gaps once. Deviation is **candidate B − baseline A**. Tolerance crossings are estimated by linear interpolation only where both recordings have support. Small times can appear in scientific notation.
- One out-of-tolerance interval continues across neighboring samples while the deviation stays strictly outside the same tolerance bound. A return to the bound, a direction reversal, or a sampling gap ends that interval.
- Time-weighted RMSE integrates squared deviation along the interpolated segments and divides by their comparable duration before taking the square root. Gaps contribute neither error nor duration. Inserting extra points on the same straight segment leaves the result unchanged.

## Run locally and deploy

Download the repository and open `index.html` in a modern browser. The app is plain HTML, CSS and JavaScript with Canvas charts — no dependencies to install and no build to run.

To publish your own copy, open **Settings → Pages** in your repository and deploy **main / (root)** with **Deploy from a branch**. See the [GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Tests

`assets/compare.js` also exports itself as CommonJS, so the comparison core runs under Node.js 22 or newer with nothing to install:

```sh
npm run lint
node --test
```

The suite covers CSV parsing, column guessing, trigger alignment, the tolerance boundary, and how out-of-tolerance intervals split and merge. One test pins the demo numbers quoted above so the docs cannot drift.

## License

TraceLab code is licensed under the [MIT License](LICENSE). The two measured Tektronix CSV excerpts use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Data attribution](samples/tektronix-mdo3024/README.md#data-provenance)
