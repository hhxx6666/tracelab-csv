import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { TIME_UNIT_SCALES, INSTRUMENT_PRESETS, parseCSV, guessColumns, detectPreset, prepare, compare, motorCSV } = require('../assets/compare.js');

const close = (actual, expected, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} 与 ${expected} 的差超过 ${epsilon}`);

const series = (time, values) => ({ time, values });
const columns = (over = {}) => ({ time: 'time_s', signal: 'y', trigger: 'trig', timeUnit: 's', ...over });
const event = (over = {}) => ({ edge: 'rising', threshold: 0.5, occurrence: 1, ...over });

test('解析表头与数据行，去掉 BOM 和首尾空白', () => {
  const csv = parseCSV('\uFEFF time_s , y \r\n0, 0\r\n1, 2\r\n');
  assert.deepEqual(csv.headers, ['time_s', 'y']);
  assert.deepEqual(csv.records, [['0', '0'], ['1', '2']]);
});

test('按表头自动识别逗号、分号和制表符分隔', () => {
  assert.deepEqual(parseCSV('a,b\n1,2\n3,4').records, [['1', '2'], ['3', '4']]);
  assert.deepEqual(parseCSV('a;b\n1;2\n3;4').records, [['1', '2'], ['3', '4']]);
  assert.deepEqual(parseCSV('a\tb\n1\t2\n3\t4').records, [['1', '2'], ['3', '4']]);
});

test('支持带引号的字段，包括引号内的分隔符与转义引号', () => {
  const csv = parseCSV('"time,s","say ""hi"""\n1,"a,b"\n2,c\n');
  assert.deepEqual(csv.headers, ['time,s', 'say "hi"']);
  assert.deepEqual(csv.records[0], ['1', 'a,b']);
});

test('跳过开头的空行与结尾的空行', () => {
  assert.deepEqual(parseCSV('\n\n a,b\n1,2\n3,4\n\n\n').records, [['1', '2'], ['3', '4']]);
});

test('先按文件跳过指定的物理前置行，再识别分隔符与列名', () => {
  const raw = '\uFEFFModel,MDO3024\r\nHorizontal Units,s\r\nSample Interval,0.0001\r\nVertical Units,V\r\nTIME,CH1\r\n0,1\r\n0.0001,2';
  assert.deepEqual(parseCSV(raw).headers, ['Model', 'MDO3024']);
  assert.deepEqual(parseCSV(raw, 4), { headers: ['TIME', 'CH1'], records: [['0', '1'], ['0.0001', '2']] });
  assert.deepEqual(parseCSV('Model,MDO3024\nTIME;CH1\n0;1\n1;2', 1).headers, ['TIME', 'CH1']);
  assert.deepEqual(parseCSV('ignored\rTIME,CH1\r0,1\r1,2', 1).headers, ['TIME', 'CH1']);
  assert.throws(() => parseCSV(raw, 99), /找不到 CSV 表头/);
  for (const rows of [-1, 0.5, Infinity]) assert.throws(() => parseCSV(raw, rows), /非负整数/);
});

test('Tektronix 实测双波形跳过四行后可按 2.5 V 上升沿对齐', () => {
  const scopeColumns = { time: 'TIME', signal: 'CH1', trigger: 'CH1', timeUnit: 's' };
  const traces = ['rising.csv', 'rising-candidate.csv'].map(name => {
    const source = readFileSync(new URL('../samples/tektronix-mdo3024/' + name, import.meta.url), 'utf8');
    const csv = parseCSV(source, 4);
    assert.deepEqual(csv.headers, ['TIME', 'CH1']);
    assert.equal(csv.records.length, 97);
    return prepare(csv, scopeColumns, event({ threshold: 2.5 }));
  });
  close(traces[0].triggerTime * 1e9, 0.0625);
  close(traces[1].triggerTime * 1e9, 0.43333333333333335);
  const result = compare(...traces, 0.4);
  assert.equal(result.gaps.length, 0);
  close(result.comparableDuration * 1e9, 38.02916666666666);
  close(result.peak.delta, -0.58333333, 1e-8);
  close(result.rmse, 0.1718236, 1e-8);
  assert.equal(result.intervals.length, 2);
  assert.deepEqual(result.intervals.map(interval => interval.sign), [1, -1]);
  close(result.intervals[0].start * 1e9, -1.9458333333333333);
  close(result.intervals[0].end * 1e9, -1.0375);
  close(result.intervals[1].start * 1e9, 0.5916666666666667);
  close(result.intervals[1].end * 1e9, 1.654166666666667);
  close(result.duration * 1e9, 1.9708333333333345);
});

test('拒绝无法安全解析的 CSV', () => {
  assert.throws(() => parseCSV('   '), /为空/);
  assert.throws(() => parseCSV('only\n1'), /至少需要两列/);
  assert.throws(() => parseCSV('a,a\n1,2\n3,4'), /互不重复/);
  assert.throws(() => parseCSV('a,\n1,2\n3,4'), /列名须非空/);
  assert.throws(() => parseCSV('a,b\n1,2'), /至少需要两行数据/);
  assert.throws(() => parseCSV('a,b\n1,2\n3'), /列数与表头不一致/);
  assert.throws(() => parseCSV('a,b\n1,"2\n3,4'), /未闭合的引号/);
  assert.throws(() => parseCSV('a,b\n1,2"3\n4,5'), /引号格式不正确/);
});

test('推断时间、触发和信号列，并识别毫秒单位', () => {
  assert.deepEqual(guessColumns(['time_s', 'start_cmd', 'speed_rpm']), {
    time: 'time_s', signal: 'speed_rpm', trigger: 'start_cmd', timeUnit: 's',
  });
  assert.equal(guessColumns(['Time (ms)', 'speed_rpm']).timeUnit, 'ms');
  assert.equal(guessColumns(['时间', '转速']).timeUnit, 's');
  assert.equal(guessColumns(['t', 'a', 'b']).trigger, '');
});

test('在线性插值处定位触发事件，并从该点重新计时', () => {
  const csv = parseCSV('time_s,trig,y\n0,0,0\n2,1,10\n4,1,20\n');
  const prepared = prepare(csv, columns(), event());
  assert.equal(prepared.triggerTime, 1);
  assert.deepEqual(prepared.time, [-1, 1, 3]);
  assert.deepEqual(prepared.values, [0, 10, 20]);
});

test('支持第 n 次穿越、下降沿和首个采样点对齐', () => {
  const repeats = parseCSV('time_s,trig,y\n0,0,0\n1,1,0\n2,0,0\n3,1,0\n4,1,0\n');
  assert.equal(prepare(repeats, columns(), event()).triggerTime, 0.5);
  assert.equal(prepare(repeats, columns(), event({ occurrence: 2 })).triggerTime, 2.5);

  const falling = parseCSV('time_s,trig,y\n0,1,0\n2,0,0\n');
  assert.equal(prepare(falling, columns(), event({ edge: 'falling' })).triggerTime, 1);

  const first = prepare(repeats, columns({ trigger: '' }), event({ edge: 'first' }));
  assert.equal(first.triggerTime, 0);
});

test('拒绝倒序时间轴、非数值列和缺失的触发事件', () => {
  assert.throws(() => prepare(parseCSV('time_s,trig,y\n0,0,0\n0,1,1\n'), columns(), event()), /严格递增/);
  assert.throws(() => prepare(parseCSV('time_s,trig,y\n0,0,0\n1,1,n\/a\n'), columns(), event()), /包含空值或非数值/);
  assert.throws(() => prepare(parseCSV('time_s,trig,y\n0,0,0\n1,1,1\n'), columns(), event({ occurrence: 3 })), /未找到第 3 次上升穿越阈值/);
  assert.throws(() => prepare(parseCSV('time_s,trig,y\n0,0,0\n1,1,1\n'), columns({ signal: 'missing' }), event()), /请选择有效/);
});

test('只比较重叠时段，并在两条时间轴的并集上插值', () => {
  const result = compare(series([0, 2], [0, 0]), series([1, 3], [10, 10]), 1);
  assert.equal(result.start, 1);
  assert.equal(result.end, 2);
  assert.deepEqual(result.points.map(point => point.t), [1, 2]);
  assert.deepEqual(result.points.map(point => point.delta), [10, 10]);
});

test('偏差严格大于容差才算超差，等于容差视为合格', () => {
  assert.equal(compare(series([0, 1], [0, 0]), series([0, 1], [50, 50]), 50).intervals.length, 0);
  assert.equal(compare(series([0, 1], [0, 0]), series([0, 1], [50.5, 50.5]), 50).intervals.length, 1);
});

test('相邻超差采样合并成一个区间，并保留峰值', () => {
  const result = compare(series([0, 1, 2], [0, 0, 0]), series([0, 1, 2], [60, 80, 60]), 50);
  assert.equal(result.intervals.length, 1);
  assert.deepEqual([result.intervals[0].start, result.intervals[0].end], [0, 2]);
  assert.equal(result.intervals[0].peak.delta, 80);
  assert.equal(result.duration, 2);
  assert.equal(result.peak.delta, 80);
});

test('一段内从正超差跨到负超差时切分成两个方向相反的区间', () => {
  const result = compare(series([0, 1], [0, 0]), series([0, 1], [60, -60]), 50);
  assert.equal(result.intervals.length, 2);
  assert.deepEqual(result.intervals.map(interval => interval.sign), [1, -1]);
  close(result.intervals[0].start, 0);
  close(result.intervals[0].end, 10 / 120);
  close(result.intervals[1].start, 110 / 120);
  close(result.intervals[1].end, 1);
});

test('反向穿越后与同方向的相邻区间合并，并保留各自峰值', () => {
  for (const direction of [1, -1]) {
    const result = compare(series([0, 1, 2], [0, 0, 0]), series([0, 1, 2], [-60, 60, 70].map(value => direction * value)), 50);
    assert.equal(result.intervals.length, 2);
    assert.deepEqual(result.intervals.map(interval => interval.sign), [-direction, direction]);
    assert.deepEqual(result.intervals.map(interval => interval.peak.delta), [-60 * direction, 70 * direction]);
    close(result.intervals[0].start, 0);
    close(result.intervals[0].end, 1 / 12);
    close(result.intervals[1].start, 11 / 12);
    close(result.intervals[1].end, 2);
    close(result.duration, 7 / 6);
  }
});

test('两个有限端点的差值溢出时仍能求出反向穿越时间', () => {
  const peak = Number.MAX_VALUE;
  const result = compare(series([0, 1], [0, 0]), series([0, 1], [-peak, peak]), peak / 2);
  assert.deepEqual(result.intervals.map(({ start, end }) => [start, end]), [[0, 0.25], [0.75, 1]]);
});

test('同方向的超差区间在采样缺口或恰好等于容差的采样点处分段', () => {
  const baseline = series([0, 1, 2, 3], [0, 0, 0, 0]);
  baseline.gaps = [{ start: 1, end: 2 }];
  const result = compare(baseline, series([0, 1, 2, 3], [60, 70, 80, 90]), 50);
  assert.deepEqual(result.intervals.map(({ start, end, peak }) => [start, end, peak.delta]), [[0, 1, 70], [2, 3, 90]]);
  assert.equal(result.duration, 2);

  const touches = compare(series([0, 1, 2], [0, 0, 0]), series([0, 1, 2], [60, 50, 70]), 50);
  assert.deepEqual(touches.intervals.map(({ start, end, peak }) => [start, end, peak.delta]), [[0, 1, 60], [1, 2, 70]]);
  assert.equal(touches.duration, 2);
});

test('超差区间的端点落在容差边界上而不是采样点上', () => {
  const result = compare(series([0, 2], [0, 0]), series([0, 2], [30, 90]), 50);
  const [interval] = result.intervals;
  close(interval.start, 2 / 3);
  close(interval.end, 2);
  close(result.duration, 4 / 3);
});

test('拒绝负容差和没有重叠的时段', () => {
  assert.throws(() => compare(series([0, 1], [0, 0]), series([0, 1], [0, 0]), -1), /容差须为大于或等于 0/);
  assert.throws(() => compare(series([0, 1], [0, 0]), series([5, 6], [0, 0]), 0), /没有可比较的重叠时段/);
});

test('100 ms 采样缺口会截断曲线，并排除缺口中的插值超差起点', () => {
  const build = (rows, maximum) => prepare(parseCSV('time_s,y\n' + rows), columns(), event({ edge: 'first' }), maximum);
  const a = build('0,0\n.001,0\n.101,0\n.102,0\n.103,0');
  const b = build('0,0\n.001,0\n.101,100\n.102,100\n.103,100');
  const result = compare(a, b, 10);
  close(result.intervals[0].start, 0.101);
  close(result.comparableDuration, 0.003);
  close(result.duration, 0.002);
  assert.deepEqual(result.gaps.map(gap => gap.source), ['A', 'B']);
  assert.deepEqual(result.points.filter(point => point.breakBefore).map(point => point.t), [0, 0.101]);
  const sparse = compare(build('0,0\n.001,0\n.101,0'), build('0,0\n.001,0\n.101,100'), 10);
  assert.equal(sparse.gaps.length, 2);
  assert.equal(sparse.intervals.length, 0);
  close(sparse.comparableDuration, 0.001);
  close(compare(build('0,0\n.001,0\n.101,0\n.103,0', 0.11),
    build('0,0\n.001,0\n.101,100\n.103,100', 0.11), 10).intervals[0].start, 0.011);
});

test('显式间隔上限能标记全空档，也会拒绝跨缺口的触发沿', () => {
  const csv = parseCSV('time_s,trig,y\n0,0,0\n.1,1,20');
  assert.throws(() => prepare(csv, columns(), event(), 0.015), /触发沿跨采样缺口/);
  const a = prepare(csv, columns(), event({ edge: 'first' }), 0.015);
  const result = compare(a, series([0, 0.1], [5, 5]), 10);
  assert.equal(result.comparableDuration, 0);
  assert.equal(result.rmse, null);
  assert.equal(result.peak, null);
  assert.deepEqual(result.intervals, []);
  assert.deepEqual(result.points, []);
});

test('RMSE integrates the squared deviation over comparable time only', () => {
  const baseline = series([0, 1, 3, 4], [0, 0, 0, 0]);
  baseline.gaps = [{ start: 1, end: 3 }];
  const uniform = compare(baseline, series([0, 1, 3, 4], [-2, 2, 4, 4]), 10);
  const denser = compare(baseline, series([0, 0.2, 0.8, 1, 3, 4], [-2, -1.2, 1.2, 2, 4, 4]), 10);
  close(uniform.rmse, Math.sqrt((4 / 3 + 16) / 2));
  close(denser.rmse, uniform.rmse);
});

test('内置样例与 README 公布的演示数字一致', () => {
  const build = side => {
    const csv = parseCSV(motorCSV(side === 'b'));
    return { csv, columns: guessColumns(csv.headers) };
  };
  const baseline = build('a');
  const candidate = build('b');
  assert.deepEqual(baseline.csv.headers, ['time_s', 'start_cmd', 'speed_rpm']);
  assert.equal(baseline.csv.records.length, 204);
  assert.equal(candidate.csv.records.length, 286);

  const a = prepare(baseline.csv, baseline.columns, event());
  const b = prepare(candidate.csv, candidate.columns, event());
  close(a.triggerTime, 1.2125, 1e-6);
  close(b.triggerTime, 1.86, 1e-6);

  const result = compare(a, b, 50);
  assert.equal(result.intervals.length, 1);
  close(result.intervals[0].start, 0.583, 1e-3);
  close(result.intervals[0].end, 1.366, 1e-3);
  close(result.duration, 0.782, 1e-3);
  close(result.peak.delta, 167.0, 0.1);
  assert.equal(result.intervals[0].sign, 1);
});

test('仪器 CSV 预设支持 Tektronix、Keysight、Rigol 与 Saleae Logic 格式', () => {
  const tekSource = readFileSync(new URL('../samples/tektronix-mdo3024/rising.csv', import.meta.url), 'utf8');
  assert.equal(detectPreset(tekSource), 'tektronix-mdo');
  const tekPreset = INSTRUMENT_PRESETS['tektronix-mdo'];
  const tekCsv = parseCSV(tekSource, tekPreset.skipRows, tekPreset.skipDataRows);
  assert.deepEqual(guessColumns(tekCsv.headers, 'tektronix-mdo'), {
    time: 'TIME', signal: 'CH1', trigger: 'CH1', timeUnit: 's',
  });

  const keysightRaw = 'x-axis,1,2\nsecond,Volt,Volt\n0.000,0.0,0.0\n0.001,3.3,1.8\n';
  assert.equal(detectPreset(keysightRaw), 'keysight');
  const ksPreset = INSTRUMENT_PRESETS.keysight;
  const ksCsv = parseCSV(keysightRaw, ksPreset.skipRows, ksPreset.skipDataRows);
  assert.deepEqual(ksCsv.headers, ['x-axis', '1', '2']);
  assert.equal(ksCsv.records.length, 2);
  assert.deepEqual(guessColumns(ksCsv.headers, 'keysight'), {
    time: 'x-axis', signal: '1', trigger: '1', timeUnit: 's',
  });

  const rigolRaw = 'X,CH1,CH2\nSecond,Volt,Volt\n0.0,0.0,0.0\n0.002,5.0,3.3\n';
  assert.equal(detectPreset(rigolRaw), 'rigol');
  const rigolPreset = INSTRUMENT_PRESETS.rigol;
  const rigolCsv = parseCSV(rigolRaw, rigolPreset.skipRows, rigolPreset.skipDataRows);
  assert.equal(rigolCsv.records.length, 2);
  assert.deepEqual(guessColumns(rigolCsv.headers, 'rigol'), {
    time: 'X', signal: 'CH1', trigger: 'CH1', timeUnit: 's',
  });

  const saleaeRaw = 'Time [s],Channel 0,Channel 1\n0.000,0,0\n0.005,1,0\n';
  assert.equal(detectPreset(saleaeRaw), 'saleae');
  const saleaePreset = INSTRUMENT_PRESETS.saleae;
  const saleaeCsv = parseCSV(saleaeRaw, saleaePreset.skipRows, saleaePreset.skipDataRows);
  assert.deepEqual(guessColumns(saleaeCsv.headers, 'saleae'), {
    time: 'Time [s]', signal: 'Channel 0', trigger: 'Channel 0', timeUnit: 's',
  });

  // 通用预设不覆盖毫秒/微秒/纳秒时间列自动识别，非通用预设则强制使用预设时间单位。
  assert.equal(guessColumns(['Time (ms)', 'speed_rpm'], 'generic').timeUnit, 'ms');
  assert.equal(guessColumns(['Time (us)', 'vout'], 'generic').timeUnit, 'us');
  assert.equal(guessColumns(['Time (μs)', 'vout'], 'generic').timeUnit, 'us');
  assert.equal(guessColumns(['Time (ns)', 'ch1'], 'generic').timeUnit, 'ns');
  assert.equal(guessColumns(['TIME', 'CH1'], 'tektronix-mdo').timeUnit, 's');
  for (const preset of Object.values(INSTRUMENT_PRESETS)) {
    assert.ok(preset.label && preset.labelEn, `Preset ${preset.id} must provide ZH and EN labels`);
  }
});

test('支持 s / ms / us / ns 时间单位换算与跨单位触发对齐', () => {
  assert.deepEqual(Object.keys(TIME_UNIT_SCALES), ['s', 'ms', 'us', 'ns']);
  const usCsv = parseCSV('time_us,trig,v\n0,0,0\n1000,1,2\n2000,1,4\n');
  const nsCsv = parseCSV('time_ns,trig,v\n0,0,0\n1000000,1,2\n2000000,1,4\n');
  const fromUs = prepare(usCsv, { time: 'time_us', signal: 'v', trigger: 'trig', timeUnit: 'us' }, event());
  const fromNs = prepare(nsCsv, { time: 'time_ns', signal: 'v', trigger: 'trig', timeUnit: 'ns' }, event());
  close(fromUs.triggerTime, 0.0005, 1e-12);
  close(fromNs.triggerTime, 0.0005, 1e-12);
  const diff = compare(fromUs, fromNs, 0.01);
  assert.equal(diff.intervals.length, 0);
  close(diff.comparableDuration, 0.002, 1e-12);
  assert.throws(() => prepare(usCsv, { time: 'time_us', signal: 'v', trigger: 'trig', timeUnit: 'ps' }, event()), /不支持的时间单位/);
});

test('所有解析、准备与对比错误均同时提供结构化错误码与英文提示（不破坏默认中文报错）', () => {
  const checkBilingualError = (fn, expectedCode, zhPattern, enPattern) => {
    let caught = null;
    try {
      fn();
    } catch (err) {
      caught = err;
    }
    assert.ok(caught instanceof Error, `Expected Error for ${expectedCode}`);
    assert.equal(caught.code, expectedCode);
    assert.match(caught.message, zhPattern);
    assert.equal(typeof caught.messageEn, 'string');
    assert.match(caught.messageEn, enPattern);
    assert.ok(!/[\u4e00-\u9fff]/.test(caught.messageEn), `English error must not contain Chinese: ${caught.messageEn}`);
  };

  checkBilingualError(() => parseCSV('   '), 'EMPTY_CSV', /为空/, /empty/i);
  checkBilingualError(() => parseCSV('a,b\n1,2\n3'), 'COLUMN_COUNT_MISMATCH', /第 2 条/, /Row 2/i);
  checkBilingualError(
    () => prepare(parseCSV('time_s,trig,y\n0,0,0\n1,0,1\n'), columns(), event()),
    'TRIGGER_NOT_FOUND',
    /未找到第 1 次上升/,
    /rising crossing #1/i
  );
  checkBilingualError(
    () => prepare(parseCSV('time_s,trig,y\n0,0,0\n1,1,1\n'), columns({ timeUnit: 'ps' }), event()),
    'UNSUPPORTED_TIME_UNIT',
    /不支持的时间单位/,
    /Unsupported time unit/i
  );
  checkBilingualError(
    () => compare(series([0, 1], [0, 0]), series([5, 6], [0, 0]), 0),
    'NO_OVERLAP',
    /没有可比较的重叠时段/,
    /No overlapping time span/i
  );
  checkBilingualError(
    () => compare(series([0, 1], [0, 0]), series([0, 1], [0, 0]), -1),
    'INVALID_TOLERANCE',
    /容差/,
    /Tolerance/i
  );
});

test('大时间基准不改变微秒触发对齐、采样缺口与波形差值', () => {
  const trace = origin => {
    const rows = [0, 1, 2, 4, 5].map((offset, i) => [origin + offset, Number(i > 0), i]);
    return prepare(parseCSV(['time_s,trig,y', ...rows].join('\n')), columns({ timeUnit: 'us' }), event(), 1.5e-6);
  };
  const base = trace(0);
  const shifted = trace(1760000000000000);
  assert.deepEqual(shifted.time, base.time);
  assert.deepEqual(shifted.gaps, base.gaps);
  assert.equal(shifted.gaps.length, 1);
  assert.equal(compare(base, shifted, 0).rmse, 0);
});

test('极大正负触发电压跨零时插值仍位于中点', () => {
  const csv = parseCSV('time_s,trig,y\n0,-1e308,0\n2,1e308,1\n');
  assert.equal(prepare(csv, columns(), event({ threshold: 0 })).triggerTime, 1);
});
