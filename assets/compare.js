(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TraceCompare = api;
})(globalThis, function () {
  'use strict';

  const TIME_UNIT_SCALES = Object.freeze({
    s: 1,
    ms: 1e-3,
    us: 1e-6,
    ns: 1e-9,
  });

  const INSTRUMENT_PRESETS = Object.freeze({
    generic: Object.freeze({
      id: 'generic',
      label: '通用 CSV（手动）',
      labelEn: 'Generic CSV (manual)',
      skipRows: 0,
      skipDataRows: 0,
      timeUnit: null,
      signalUnit: '',
    }),
    'tektronix-mdo': Object.freeze({
      id: 'tektronix-mdo',
      label: 'Tektronix MDO/MSO（跳过 4 行元数据）',
      labelEn: 'Tektronix MDO/MSO (skip 4 preamble rows)',
      skipRows: 4,
      skipDataRows: 0,
      timeUnit: 's',
      signalUnit: 'V',
      timePattern: /^TIME$/i,
      signalPattern: /^CH\d+$/i,
    }),
    keysight: Object.freeze({
      id: 'keysight',
      label: 'Keysight / Agilent InfiniiVision（跳过单位行）',
      labelEn: 'Keysight / Agilent InfiniiVision (skip units row)',
      skipRows: 0,
      skipDataRows: 1,
      timeUnit: 's',
      signalUnit: 'V',
      timePattern: /^(?:x-axis|time)$/i,
      signalPattern: /^(?:\d+|CH\d+|Channel\s*\d+)$/i,
    }),
    rigol: Object.freeze({
      id: 'rigol',
      label: 'Rigol DS/MSO（跳过单位行）',
      labelEn: 'Rigol DS/MSO (skip units row)',
      skipRows: 0,
      skipDataRows: 1,
      timeUnit: 's',
      signalUnit: 'V',
      timePattern: /^(?:X|Time)$/i,
      signalPattern: /^CH\d+$/i,
    }),
    saleae: Object.freeze({
      id: 'saleae',
      label: 'Saleae Logic 2 CSV（Time [s]）',
      labelEn: 'Saleae Logic 2 CSV (Time [s])',
      skipRows: 0,
      skipDataRows: 0,
      timeUnit: 's',
      signalUnit: 'V',
      timePattern: /^Time\s*\[s\]$/i,
      signalPattern: /^Channel\s*\d+/i,
    }),
  });

  function traceError(code, zh, en) {
    const error = new Error(zh);
    error.code = code;
    error.messageEn = en;
    return error;
  }

  function parseCSV(source, skipRows = 0, skipDataRows = 0) {
    if (!Number.isSafeInteger(skipRows) || skipRows < 0) {
      throw traceError('INVALID_SKIP_ROWS', '跳过的前置行数须为非负整数。', 'Preamble rows to skip must be a non-negative integer.');
    }
    if (!Number.isSafeInteger(skipDataRows) || skipDataRows < 0) {
      throw traceError('INVALID_SKIP_DATA_ROWS', '跳过的数据行数须为非负整数。', 'Data rows to skip must be a non-negative integer.');
    }
    const input = source.replace(/^\uFEFF/, '');
    const lineEnd = /\r\n|\r|\n/g;
    for (let i = 0; i < skipRows; i++) {
      if (!lineEnd.exec(input)) {
        throw traceError('HEADER_NOT_FOUND', '跳过前置行后找不到 CSV 表头。', 'Could not find a CSV header after skipping preamble rows.');
      }
    }
    const text = input.slice(lineEnd.lastIndex).replace(/^(?:[^\S\r\n]*(?:\r\n|\r|\n))+/, '');
    if (!text.trim()) throw traceError('EMPTY_CSV', 'CSV 文件为空。', 'CSV file is empty.');
    const header = text.match(/^(?:"(?:[^"]|"")*"|[^"\r\n])*/)?.[0] ?? '';
    const unquoted = header.replace(/"(?:[^"]|"")*"/g, '');
    const delimiter = [',', ';', '\t'].reduce((best, next) =>
      unquoted.split(next).length > unquoted.split(best).length ? next : best);
    const records = [];
    let record = [];
    let field = '';
    let inQuotes = false;
    let closedQuote = false;
    for (let i = 0; i <= text.length; i++) {
      const char = text[i];
      if (inQuotes) {
        if (char === '"' && text[i + 1] === '"') {
          field += '"';
          i++;
        } else if (char === '"') {
          inQuotes = false;
          closedQuote = true;
        } else if (char === undefined) {
          throw traceError('UNCLOSED_QUOTE', 'CSV 中有未闭合的引号。', 'CSV contains an unclosed quote.');
        } else {
          field += char;
        }
        continue;
      }
      const endRecord = char === undefined || char === '\n' || char === '\r';
      if (endRecord || char === delimiter) {
        record.push(field.trim());
        field = '';
        closedQuote = false;
        if (endRecord) {
          if (record.length > 1 || record[0] !== '') records.push(record);
          record = [];
          if (char === '\r' && text[i + 1] === '\n') i++;
        }
        continue;
      }
      if (char === '"' && !closedQuote && !field.trim()) {
        field = '';
        inQuotes = true;
      } else if (char === '"' || (closedQuote && !/\s/.test(char))) {
        throw traceError('MALFORMED_QUOTE', 'CSV 中的引号格式不正确。', 'CSV contains a malformed quoted field.');
      } else {
        field += char;
      }
    }
    const headers = records.shift() ?? [];
    if (skipDataRows > 0) records.splice(0, skipDataRows);
    if (headers.length < 2 || headers.some(name => !name) || new Set(headers).size !== headers.length) {
      throw traceError('INVALID_HEADERS', 'CSV 表头至少需要两列，列名须非空且互不重复。', 'CSV header requires at least two non-empty, distinct column names.');
    }
    if (records.length < 2) {
      throw traceError('TOO_FEW_ROWS', 'CSV 至少需要两行数据。', 'CSV requires at least two data rows.');
    }
    const invalidRow = records.findIndex(row => row.length !== headers.length);
    if (invalidRow >= 0) {
      throw traceError(
        'COLUMN_COUNT_MISMATCH',
        `第 ${invalidRow + 1} 条数据的列数与表头不一致。`,
        `Row ${invalidRow + 1} does not match the header column count.`
      );
    }
    return { headers, records };
  }

  function numeric(text) {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return NaN;
    return Number(text);
  }

  function guessColumns(headers, presetId) {
    const preset = presetId && INSTRUMENT_PRESETS[presetId];
    const time = (preset?.timePattern && headers.find(name => preset.timePattern.test(name)))
      ?? headers.find(name => /^(time|timestamp|t|x-axis|x)(?:\W|_|$)|^时间/i.test(name)) ?? headers[0];
    const trigger = headers.find(name => name !== time && /trigger|start|command|enable|触发|指令|启动/i.test(name)) ?? '';
    const signal = (preset?.signalPattern && headers.find(name => name !== time && preset.signalPattern.test(name)))
      ?? headers.find(name => name !== time && name !== trigger && /rpm|speed|value|signal|转速|信号/i.test(name))
      ?? headers.find(name => name !== time && name !== trigger) ?? headers.find(name => name !== time);
    const inferredUnit = /(?:^|[\s(_\[])ns(?:$|[\s)\]])|纳秒/i.test(time) ? 'ns'
      : /(?:^|[\s(_\[])(?:us|µs|μs)(?:$|[\s)\]])|微秒/i.test(time) ? 'us'
      : /(?:^|[\s(_\[])ms(?:$|[\s)\]])|毫秒/i.test(time) ? 'ms'
      : 's';
    const timeUnit = (preset && preset.timeUnit) ? preset.timeUnit : inferredUnit;
    const resolvedTrigger = trigger || (preset && preset.id !== 'generic' ? signal : '');
    return { time, signal, trigger: resolvedTrigger, timeUnit };
  }

  function detectPreset(source) {
    const head = source.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/, 6);
    const first = head[0] ?? '';
    const second = head[1] ?? '';
    if (/^Model\s*,/i.test(first) && head.some(line => /^TIME\s*,/i.test(line))) return 'tektronix-mdo';
    if (/^x-axis\s*,/i.test(first) && /^second\s*,/i.test(second)) return 'keysight';
    if (/^X\s*,\s*CH\d+/i.test(first) && /^(?:Second|s)\s*,\s*Volt/i.test(second)) return 'rigol';
    if (/^Time\s*\[s\]\s*,/i.test(first)) return 'saleae';
    return null;
  }

  function sampleLimit(time, maximum) {
    if (maximum !== undefined) {
      if (!Number.isFinite(maximum) || maximum <= 0) {
        throw traceError('INVALID_MAX_GAP', '最大采样间隔须大于 0。', 'Maximum sample interval must be greater than 0.');
      }
      return maximum;
    }
    const sizes = time.slice(1).map((t, i) => t - time[i]).sort((a, b) => a - b);
    return 5 * sizes[Math.floor((sizes.length - 1) / 2)];
  }

  function exceedsGap(from, to, limit) {
    return to - from > limit + 4 * Number.EPSILON * Math.max(Math.abs(from), Math.abs(to), limit);
  }

  function prepare(csv, columns, event, maximum) {
    const indices = [columns.time, columns.signal, columns.trigger].map(name => csv.headers.indexOf(name));
    const useTrigger = event.edge !== 'first';
    const required = useTrigger ? indices : indices.slice(0, 2);
    if (required.includes(-1) || indices[0] === indices[1]) {
      throw traceError('INVALID_COLUMNS', '请选择有效的时间列、信号列和所需的触发列。', 'Select valid time, signal, and trigger columns.');
    }
    const time = [];
    const values = [];
    let origin;
    let previousTime;
    let triggerIndex;
    let found = 0;
    let previousTrigger;
    const scale = TIME_UNIT_SCALES[columns.timeUnit ?? 's'];
    if (!scale) {
      throw traceError('UNSUPPORTED_TIME_UNIT', '不支持的时间单位，请选择 s、ms、us 或 ns。', 'Unsupported time unit; choose s, ms, us, or ns.');
    }
    for (const [index, row] of csv.records.entries()) {
      const rawTime = numeric(row[indices[0]]);
      const t = rawTime * scale;
      const y = numeric(row[indices[1]]);
      const trigger = useTrigger ? numeric(row[indices[2]]) : 0;
      if (![t, y, trigger].every(Number.isFinite)) {
        throw traceError(
          'NON_NUMERIC_VALUE',
          `第 ${index + 1} 条数据的所选列包含空值或非数值。`,
          `Row ${index + 1} contains an empty or non-numeric value in a selected column.`
        );
      }
      if (index > 0 && rawTime <= previousTime) {
        throw traceError(
          'NON_MONOTONIC_TIME',
          `时间列必须严格递增，第 ${index + 1} 条数据重复或倒序。`,
          `Time column must be strictly increasing (duplicate or out-of-order timestamp at row ${index + 1}).`
        );
      }
      if (index > 0 && useTrigger && triggerIndex === undefined) {
        const rising = previousTrigger < event.threshold && trigger >= event.threshold;
        const falling = previousTrigger > event.threshold && trigger <= event.threshold;
        if ((event.edge === 'rising' ? rising : falling) && ++found === event.occurrence) {
          triggerIndex = index;
        }
      }
      previousTrigger = trigger;
      // Work in offsets. Scaling an epoch timestamp first can lose
      // sub-sample precision and inflate the tolerance for missing samples.
      origin ??= rawTime;
      previousTime = rawTime;
      const offset = rawTime - origin;
      const seconds = Number.isFinite(offset) ? offset * scale : t - origin * scale;
      if (!Number.isFinite(seconds) || (index > 0 && seconds <= time[index - 1])) {
        throw traceError('TIME_RANGE_PRECISION', '对齐后的时间范围超出数值精度。', 'Aligned time range exceeds numeric precision.');
      }
      time.push(seconds);
      values.push(y);
    }
    const maxSampleGap = sampleLimit(time, maximum);
    let triggerOffset = 0;
    if (useTrigger) {
      if (triggerIndex === undefined) {
        throw traceError(
          'TRIGGER_NOT_FOUND',
          `未找到第 ${event.occurrence} 次${event.edge === 'rising' ? '上升' : '下降'}穿越阈值 ${event.threshold}。`,
          `Did not find ${event.edge === 'rising' ? 'rising' : 'falling'} crossing #${event.occurrence} across threshold ${event.threshold}.`
        );
      }
      const before = time[triggerIndex - 1];
      const after = time[triggerIndex];
      if (exceedsGap(before, after, maxSampleGap)) {
        throw traceError(
          'TRIGGER_ACROSS_GAP',
          '所选触发沿跨采样缺口，无法确定触发时刻。请选择首个采样点或检查最大采样间隔。',
          'Selected trigger edge spans a sampling gap. Choose First sample alignment or increase the max sample interval.'
        );
      }
      const previous = numeric(csv.records[triggerIndex - 1][indices[2]]);
      const current = numeric(csv.records[triggerIndex][indices[2]]);
      const span = current - previous;
      const fraction = Number.isFinite(span)
        ? (event.threshold - previous) / span
        : (event.threshold / 2 - previous / 2) / (current / 2 - previous / 2);
      triggerOffset = before + (after - before) * fraction;
    }
    const triggerTime = origin * scale + triggerOffset;
    const aligned = time.map(t => t - triggerOffset);
    if (!Number.isFinite(aligned.at(-1) - aligned[0]) || aligned.some((t, i) => i > 0 && t <= aligned[i - 1])) {
      throw traceError('TIME_RANGE_PRECISION', '对齐后的时间范围超出数值精度。', 'Aligned time range exceeds numeric precision.');
    }
    const gaps = [];
    for (let i = 1; i < time.length; i++) {
      if (exceedsGap(time[i - 1], time[i], maxSampleGap)) gaps.push({ start: aligned[i - 1], end: aligned[i] });
    }
    return { time: aligned, values, triggerTime, maxSampleGap, gaps };
  }

  function sampler(series) {
    let i = 0;
    return function (t) {
      const { time, values } = series;
      while (i < time.length - 2 && time[i + 1] < t) i++;
      if (t === time[i]) return values[i];
      if (t === time[i + 1]) return values[i + 1];
      const ratio = (t - time[i]) / (time[i + 1] - time[i]);
      return values[i] + (values[i + 1] - values[i]) * ratio;
    };
  }

  function timeWeightedRMSE(points, peak, comparableDuration) {
    if (peak === null) return null;
    const scale = Math.abs(peak.delta);
    if (scale === 0) return 0;
    let weightedMeanSquare = 0;
    for (let i = 1; i < points.length; i++) {
      const right = points[i];
      if (right.breakBefore) continue;
      const left = points[i - 1];
      const a = left.delta / scale;
      const b = right.delta / scale;
      const weight = (right.t - left.t) / comparableDuration;
      // Exact integral of the squared linear interpolant, divided by the segment duration.
      weightedMeanSquare += weight * (a * a + a * b + b * b) / 3;
    }
    return scale * Math.sqrt(Math.min(weightedMeanSquare, 1));
  }

  function compare(a, b, tolerance) {
    if (!Number.isFinite(tolerance) || tolerance < 0) {
      throw traceError('INVALID_TOLERANCE', '容差须为大于或等于 0 的数值。', 'Tolerance must be a number greater than or equal to 0.');
    }
    const start = Math.max(a.time[0], b.time[0]);
    const end = Math.min(a.time.at(-1), b.time.at(-1));
    if (!(start < end)) {
      throw traceError('NO_OVERLAP', '对齐后没有可比较的重叠时段。', 'No overlapping time span to compare after alignment.');
    }
    const sampleA = sampler(a);
    const sampleB = sampler(b);
    const gaps = [
      ...(a.gaps ?? []).map(gap => ({ ...gap, source: 'A' })),
      ...(b.gaps ?? []).map(gap => ({ ...gap, source: 'B' })),
    ].filter(gap => gap.start < end && gap.end > start)
      .map(gap => ({ ...gap, start: Math.max(gap.start, start), end: Math.min(gap.end, end) }))
      .sort((left, right) => left.start - right.start);
    const spans = [];
    let available = start;
    for (const gap of gaps) {
      if (gap.start > available) spans.push({ start: available, end: gap.start });
      available = Math.max(available, gap.end);
    }
    if (available < end) spans.push({ start: available, end });
    const comparableDuration = spans.reduce((sum, span) => sum + (span.end - span.start), 0);
    const points = [];
    let ia = 0;
    let ib = 0;
    for (const span of spans) {
      let t = span.start;
      while (true) {
        const va = sampleA(t);
        const vb = sampleB(t);
        const delta = vb - va;
        if (![va, vb, delta].every(Number.isFinite)) {
          throw traceError('INTERPOLATION_OVERFLOW', '数据的数值范围过大，无法进行插值。', 'Signal values exceed finite range for interpolation.');
        }
        points.push({ t, a: va, b: vb, delta, breakBefore: t === span.start });
        if (t === span.end) break;
        while (ia < a.time.length && a.time[ia] <= t) ia++;
        while (ib < b.time.length && b.time[ib] <= t) ib++;
        t = Math.min(a.time[ia] ?? Infinity, b.time[ib] ?? Infinity, span.end);
      }
    }
    const intervals = [];
    let peak = points[0] ?? null;
    for (let i = 1; i < points.length; i++) {
      const left = points[i - 1];
      const right = points[i];
      if (Math.abs(right.delta) > Math.abs(peak.delta)) peak = right;
      if (right.breakBefore) continue;
      if (Math.abs(left.delta) <= tolerance && Math.abs(right.delta) <= tolerance) continue;
      // A reversal can produce two spans within one segment. Visit the left side first.
      const signs = left.delta < right.delta ? [-1, 1] : [1, -1];
      for (const sign of signs) {
        const lo = sign * left.delta;
        const hi = sign * right.delta;
        if (lo <= tolerance && hi <= tolerance) continue;
        const crossing = () => {
          if (lo === tolerance) return left.t;
          if (hi === tolerance) return right.t;
          const difference = hi - lo;
          const fraction = Number.isFinite(difference)
            ? (tolerance - lo) / difference
            : (tolerance / 2 - lo / 2) / (hi / 2 - lo / 2);
          return left.t + (right.t - left.t) * fraction;
        };
        const from = lo > tolerance ? left.t : crossing();
        const to = hi > tolerance ? right.t : crossing();
        const spanPeak = lo >= hi ? left : right;
        const previous = intervals.at(-1);
        if (lo > tolerance && previous?.sign === sign && previous.end === left.t) {
          previous.end = to;
          if (Math.abs(spanPeak.delta) > Math.abs(previous.peak.delta)) previous.peak = spanPeak;
        } else {
          intervals.push({ start: from, end: to, sign, peak: spanPeak });
        }
      }
    }
    const duration = intervals.reduce((sum, interval) => sum + (interval.end - interval.start), 0);
    const rmse = timeWeightedRMSE(points, peak, comparableDuration);
    return { points, intervals, peak, start, end, duration, tolerance, gaps, comparableDuration, rmse };
  }

  function motorCSV(isCandidate) {
    const step = isCandidate ? 0.02 : 0.025;
    const eventSample = isCandidate ? 93 : 49;
    const firstTime = isCandidate ? 0.01 : 0;
    const lines = ['time_s,start_cmd,speed_rpm'];
    const length = isCandidate ? 286 : 204;
    for (let i = 0; i < length; i++) {
      const time = firstTime + i * step;
      const t = (i - eventSample + 0.5) * step;
      const base = t > 0 ? 1500 * (1 - Math.exp(-((t / 0.34) ** 1.65))) : 0;
      const width = t < 0.88 ? 0.27 : 0.46;
      const overshoot = 167 * Math.exp(-(((t - 0.88) / width) ** 2));
      const settle = 18 * Math.exp(-(((t - 1.63) / 0.23) ** 2));
      const ripple = t > 0 ? 2.35 * Math.sin(t * 24) * Math.exp(-t * 0.42) : 0;
      const speed = Math.max(0, base + ripple + (isCandidate ? overshoot - settle : 0));
      lines.push(`${time.toFixed(3)},${Number(i >= eventSample)},${speed.toFixed(3)}`);
    }
    return lines.join('\n') + '\n';
  }

  return { TIME_UNIT_SCALES, INSTRUMENT_PRESETS, parseCSV, guessColumns, detectPreset, prepare, compare, motorCSV };
});
