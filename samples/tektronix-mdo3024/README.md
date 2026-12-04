# Compare two measured Tektronix rising edges

[Download the exported offline HTML report](report.html?raw=1)

The two Tektronix MDO3024 captures show nominal 5 V rising edges on channel CH1. Open TraceLab's [index.html](../../index.html) in a modern browser, then use the settings below.

| Setting | Baseline A | Candidate B |
| --- | --- | --- |
| CSV | [rising.csv](rising.csv?raw=1) | [rising-candidate.csv](rising-candidate.csv?raw=1) |
| Preamble rows to skip | 4 | 4 |
| Time column and unit | `TIME`, seconds | `TIME`, seconds |
| Trigger and signal columns | `CH1` | `CH1` |
| Signal unit | V | V |

Choose the first rising edge at 2.5 V and set the absolute tolerance to 0.4 V. Leave the maximum sample interval blank for automatic detection. The files contain 97 samples each, spaced 0.4 ns apart.

| Expected result | Value |
| --- | ---: |
| Original trigger time, A / B | 0.06250 ns / 0.43333 ns |
| Comparable duration | 38.02917 ns |
| Sampling gaps | 0 |
| Out-of-tolerance intervals after alignment | −1.94583 to −1.03750 ns, +0.59167 to +1.65417 ns |
| Total out-of-tolerance duration | 1.97083 ns |
| Peak signed deviation `B − A` | −0.58333 V |
| Time-weighted RMSE | 0.17182 V |

RailTrace uses the same files to compare the 2.5 V to 5 V threshold delay against an illustrative 5–6 ns limit. These settings illustrate two analyses of the same measured pair. [RailTrace timing example](https://github.com/hhxx6666/railtrace/blob/main/examples/scope-mdo3024/README.md)

## Data provenance

Tilman Küpper (2023), *50 Ω driver circuits for digital signals: Revised test board and new measurement data*, Mendeley Data, version 1, DOI 10.17632/zmyn93k6bw.1. [Dataset](https://data.mendeley.com/datasets/zmyn93k6bw/1) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The source archive `tektronix-data.zip` has SHA-256 `3e7651b8d8948d1cf7dc7947c6f3cf227f2e98a5a5b1b5f783c08e8faf0526d4`. The excerpts retain the samples between −8.4 and 30 ns from `tektronix-data/tek0000CH1.csv` and `tektronix-data/tek0001CH1.csv`. Other metadata and samples were omitted, and line endings were normalized. The excerpts and their measurements in the report retain the source data license.
