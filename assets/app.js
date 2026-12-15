(function () {
  'use strict';

  const { INSTRUMENT_PRESETS, parseCSV, guessColumns, detectPreset, prepare, compare, motorCSV } = window.TraceCompare;
  const { draw, format, signed } = window.TraceChart;
  const get = id => document.getElementById(id);
  const canvas = get('chart');
  const stage = get('chart-stage');
  const tip = get('chart-tip');
  const maxFileSize = 10 * 1024 * 1024;
  const model = {
    lang: 'zh',
    sources: { a: null, b: null },
    demo: false,
    sampleKind: null,
    view: 'curves',
    result: null,
    geometry: null,
    cursor: -1,
    event: null,
    anchors: null,
    unitEdited: false
  };
  let importQueue = Promise.resolve();
  let importEpoch = 0;
  let frame;

  const I18N = {
    zh: {
      htmlLang: 'zh-CN',
      docTitle: 'TraceLab · 实验数据对比器',
      toggleLabel: 'EN',
      guideButton: '使用指南',
      eyebrow: 'CSV 实验分析',
      pageTitle: '实验数据对比器',
      pageSubtitle: '将两次实验对齐到同一触发事件，定位超差区间，导出独立 HTML 报告。',
      loadMotor: '载入电机样例',
      loadTektronix: '载入 Tektronix 实测样例',
      exportButton: '导出 HTML 报告',
      metricsAria: '对比摘要',
      metricResult: '对比结论',
      metricPeak: '最大偏差',
      metricDuration: '累计超差',
      metricTolerance: '允许偏差',
      chartViewAria: '图表视图',
      curvesTab: '对齐曲线',
      deltaTab: '偏差曲线',
      chartEmpty: '导入两份 CSV 并完成触发设置后，曲线会显示在这里。',
      chartHint: '悬停查看采样值',
      settingsTitle: '对比设置',
      dataFilesLabel: '数据文件',
      dropHint: '拖入或点击替换',
      dropAAria: '导入基准 A CSV',
      dropBAria: '导入新版 B CSV',
      triggerEventLabel: '触发事件',
      edgeRising: '上升沿',
      edgeFalling: '下降沿',
      edgeFirst: '首个采样点',
      toleranceLabel: '绝对容差',
      maxGapLabel: '最大采样间隔（ms）',
      maxGapPlaceholder: '自动（各自中位间隔 × 5）',
      advancedSummary: '列映射与触发参数',
      presetLabel: '仪器 CSV 预设',
      thresholdLabel: '触发阈值',
      occurrenceLabel: '触发次数（第几次）',
      skipALabel: '基准 A 跳过前置行',
      skipBLabel: '新版 B 跳过前置行',
      skipDataALabel: '基准 A 跳过数据行',
      skipDataBLabel: '新版 B 跳过数据行',
      slotA: '基准 A',
      slotB: '新版 B',
      signalUnitLabel: '信号单位',
      signalUnitPlaceholder: '如 rpm、V、°C',
      anchorTitle: '原始触发时刻',
      privacyNote: '数据只在当前浏览器中处理',
      intervalTitle: '超差区间',
      intervalSubtitle: '时间相对于触发事件，偏差 = 新版 B − 基准 A',
      colStart: '开始',
      colEnd: '结束',
      colDuration: '持续时间',
      colPeak: '区间峰值偏差',
      colDirection: '偏差方向',
      railtraceLink: 'RailTrace 在线报告预览',
      licenseLink: 'MIT 开源许可',
      guideTitle: '使用指南',
      closeAria: '关闭',
      guideStep1: '试用内置样例：点击「载入电机样例」或「载入 Tektronix 实测样例」，立即体验触发对齐、超差区间标注与离线报告导出。',
      guideStep2: '拖入自己的 CSV：拖入 Tektronix / Keysight / Rigol / Saleae CSV 时会自动识别仪器预设并填入前置行与单位行设置；也可在「列映射与触发参数」中手动调整。时间单位支持 s、ms、us 和 ns。',
      guideStep3: '选择同一个事件：展开「列映射与触发参数」，为两份文件选好时间、触发和测量信号列，再设置阈值和触发次数。没有触发列时，可选择从首个采样点对齐。',
      guideStep4: '查看并导出：绝对偏差大于容差时标红。点击「导出 HTML 报告」下载图表、参数和区间表，文件可离线打开。',
      downloadBaseline: '下载基准 CSV',
      downloadCandidate: '下载新版 CSV',
      colTime: '时间列',
      colSignal: '信号列',
      colTrigger: '触发列',
      colTriggerSelect: '选择触发列',
      colTimeUnit: '时间单位',
      unitS: '秒 (s)',
      unitMs: '毫秒 (ms)',
      unitUs: '微秒 (us)',
      unitNs: '纳秒 (ns)',
      importSlot: side => '导入' + (side === 'a' ? '基准 A' : '新版 B') + ' CSV',
      dropOrClick: '拖入文件或点击选择',
      sampleSource: kind => kind === 'tektronix' ? '实测样例' : '示例数据',
      localSource: '本地文件',
      pointsMeta: (count, label) => count.toLocaleString('zh-CN') + ' 个采样点 · ' + label,
      parseCheckMeta: '已读取文件，请检查前置行和 CSV 格式',
      outOfTol: '发现超差',
      noComparable: '无可比较时段',
      withinGap: '可比较时段内无超差',
      withinTol: '容差内',
      pending: '待对比',
      intervalCount: n => n + ' 个区间',
      motorTitle: '电机启动响应',
      motorBadge: '内置样例',
      tekTitle: 'Tektronix MDO3024 实测上升沿对比',
      tekBadge: 'Tektronix 实测',
      customTitle: '实验信号对比',
      motorDesc: '对齐到启动指令的上升沿 · t = 0',
      alignedTo: label => '对齐到' + label + ' · t = 0',
      relTime: '相对触发时间',
      comparableLabel: dur => ' · 可比较 ' + dur,
      gapCount: n => ' · ' + n + ' 处采样缺口',
      firstSample: '首个采样点',
      nthEdge: (n, edge) => '第 ' + n + ' 次' + (edge === 'rising' ? '上升沿' : '下降沿'),
      higherDir: '新版 B 高于基准',
      lowerDir: '新版 B 低于基准',
      waitingData: '等待有效的对比数据。',
      deltaLegend: '新版 B − 基准 A',
      limitLegend: '容差边界',
      intervalLegend: '超差区间',
      triggerLegend: '触发事件',
      gapLegend: '采样缺口',
      canvasAria: isDelta => (isDelta ? '偏差曲线' : '对齐信号曲线') + '。按左右方向键逐点查看。',
      chartLabels: {
        yDelta: '偏差',
        yValue: '测量值',
        xAxis: '相对触发时间 (s)',
        triggerZero: '触发 · 0 s',
        peakPrefix: '峰值偏差 '
      },
      errTriggerParams: '请输入有效的触发阈值，并将触发次数设为正整数。',
      errMaxTwoFiles: '每次最多导入两份 CSV。',
      errFileSize: name => name + ' 超过单个文件 10 MiB 的大小上限。',
      errUtf8: name => name + ' 无法读取为 UTF-8 文本。',
      errTekFetch: '当前页面通过本地文件协议打开，浏览器阻止自动读取样例 CSV。请通过本地 HTTP 服务打开，或直接将 samples/tektronix-mdo3024/rising.csv 与 rising-candidate.csv 拖入 A 和 B。',
      announcedMotor: '已载入电机启动样例。',
      announcedTek: '已载入 Tektronix MDO3024 实测上升沿样例。',
      announcedExport: '已导出独立 HTML 报告。',
      announcedCheck: '文件已读取，请检查前置行和 CSV 格式。',
      announcedDetected: (presetLabel, count) => '已自动识别「' + presetLabel + '」并导入 ' + count + ' 份 CSV。',
      announcedLoadedTwo: '已导入两份 CSV。',
      announcedLoadedOne: name => '已导入 ' + name + '。',
      reportTitle: kind => kind === 'motor' ? '电机启动响应对比报告' : kind === 'tektronix' ? 'Tektronix 实测上升沿对比报告' : '实验数据对比报告',
      reportMotorBadge: ' · 内置模拟样例',
      reportTekBadge: ' · Tektronix MDO3024 实测样例 (CC BY 4.0)',
      reportCharts: { curves: '对齐曲线', delta: '偏差曲线' },
      reportChartLegendCurves: '绿线 基准 A · 蓝线 新版 B · 红色区域 超差 · 黄色区域 采样缺口 · 灰色虚线 触发事件',
      reportChartLegendDelta: '蓝线 新版 B − 基准 A · 红色虚线 容差边界 · 红色区域 超差 · 黄色区域 采样缺口 · 灰色虚线 触发事件',
      reportNoGaps: '重叠时段内未检出缺口。',
      reportGapTitle: n => '采样缺口（' + n + '）',
      reportGapNote: (a, b) => '两份记录的最大采样间隔为 A ' + a + ' ms、B ' + b + ' ms。以下时刻相对于触发事件。',
      reportGapCols: ['记录', '缺口开始', '缺口结束'],
      reportParamsTitle: '对比参数',
      reportPresetTerm: '仪器 CSV 预设',
      reportTriggerTerm: '触发事件',
      reportOverlapTerm: '重叠时段',
      reportOverlapVal: (s, e) => s + ' 至 ' + e + '（相对于触发事件）',
      reportThreshold: v => ' · 阈值 ' + v,
      reportFooterNote: '偏差 = 新版 B − 基准 A。仅在两侧都有采样支持的时段内做线性插值。超差区间边界为插值估计。RMSE 按可比较时长加权。',
      reportRmse: '时间加权 RMSE',
      reportComparable: '可比较时长',
      reportInputDetail: (name, count, skipRows, skipDataRows, columns, event, anchor) =>
        name + ' · ' + count + ' 个采样点<br>跳过前置行 ' + skipRows + ' · 跳过数据行 ' + skipDataRows +
        ' · 时间列 ' + columns.time + ' (' + columns.timeUnit + ') · 信号列 ' + columns.signal +
        (event.edge === 'first' ? '' : ' · 触发列 ' + columns.trigger) + ' · 原始触发时刻 ' + anchor + ' s'
    },
    en: {
      htmlLang: 'en',
      docTitle: 'TraceLab · Experiment Data Comparator',
      toggleLabel: '中文',
      guideButton: 'Guide',
      eyebrow: 'CSV EXPERIMENT ANALYSIS',
      pageTitle: 'Experiment Data Comparator',
      pageSubtitle: 'Align two CSV runs on a shared trigger event, locate out-of-tolerance intervals, and export a self-contained HTML report.',
      loadMotor: 'Load motor sample',
      loadTektronix: 'Load Tektronix sample',
      exportButton: 'Export HTML report',
      metricsAria: 'Comparison summary',
      metricResult: 'Verdict',
      metricPeak: 'Peak deviation',
      metricDuration: 'Total out-of-tol.',
      metricTolerance: 'Tolerance',
      chartViewAria: 'Chart view',
      curvesTab: 'Aligned curves',
      deltaTab: 'Deviation',
      chartEmpty: 'Drop two CSV files and configure trigger settings to view the comparison chart.',
      chartHint: 'Hover to inspect samples',
      settingsTitle: 'Settings',
      dataFilesLabel: 'CSV files',
      dropHint: 'Drop or click to replace',
      dropAAria: 'Import baseline A CSV',
      dropBAria: 'Import candidate B CSV',
      triggerEventLabel: 'Trigger event',
      edgeRising: 'Rising edge',
      edgeFalling: 'Falling edge',
      edgeFirst: 'First sample',
      toleranceLabel: 'Absolute tolerance',
      maxGapLabel: 'Max sample interval (ms)',
      maxGapPlaceholder: 'Auto (5 × median interval)',
      advancedSummary: 'Column mapping & trigger',
      presetLabel: 'Instrument CSV preset',
      thresholdLabel: 'Trigger threshold',
      occurrenceLabel: 'Crossing # (n-th)',
      skipALabel: 'A preamble rows to skip',
      skipBLabel: 'B preamble rows to skip',
      skipDataALabel: 'A data rows to skip',
      skipDataBLabel: 'B data rows to skip',
      slotA: 'Baseline A',
      slotB: 'Candidate B',
      signalUnitLabel: 'Signal unit',
      signalUnitPlaceholder: 'e.g. rpm, V, °C',
      anchorTitle: 'Original trigger time',
      privacyNote: 'Files stay in your browser — never uploaded',
      intervalTitle: 'Out-of-tolerance intervals',
      intervalSubtitle: 'Time relative to trigger · deviation = Candidate B − Baseline A',
      colStart: 'Start',
      colEnd: 'End',
      colDuration: 'Duration',
      colPeak: 'Peak deviation',
      colDirection: 'Direction',
      railtraceLink: 'RailTrace live reports',
      licenseLink: 'MIT License',
      guideTitle: 'Quick guide',
      closeAria: 'Close',
      guideStep1: 'Try built-in samples: click Load motor sample or Load Tektronix sample to test trigger alignment, out-of-tolerance highlighting, and offline HTML export.',
      guideStep2: 'Drop your own CSVs: Tektronix, Keysight, Rigol, and Saleae headers are auto-detected on drop (filling preamble/units row skips automatically). Time units support s, ms, us, and ns.',
      guideStep3: 'Align on one trigger: expand Column mapping & trigger to choose time, trigger, and signal columns, or align on First sample when no trigger column exists.',
      guideStep4: 'Review & export: spans exceeding tolerance turn red. Export HTML report downloads a standalone chart and summary table.',
      downloadBaseline: 'Download baseline CSV',
      downloadCandidate: 'Download candidate CSV',
      colTime: 'Time column',
      colSignal: 'Signal column',
      colTrigger: 'Trigger column',
      colTriggerSelect: 'Select trigger column',
      colTimeUnit: 'Time unit',
      unitS: 'Seconds (s)',
      unitMs: 'Milliseconds (ms)',
      unitUs: 'Microseconds (us)',
      unitNs: 'Nanoseconds (ns)',
      importSlot: side => 'Import ' + (side === 'a' ? 'Baseline A' : 'Candidate B') + ' CSV',
      dropOrClick: 'Drop file or click to select',
      sampleSource: kind => kind === 'tektronix' ? 'Measured sample' : 'Built-in sample',
      localSource: 'Local file',
      pointsMeta: (count, label) => count.toLocaleString('en-US') + ' samples · ' + label,
      parseCheckMeta: 'Loaded — check preamble rows and CSV format',
      outOfTol: 'Out of tolerance',
      noComparable: 'No comparable overlap',
      withinGap: 'Within tol. (with gaps)',
      withinTol: 'Within tolerance',
      pending: 'Ready',
      intervalCount: n => n + (n === 1 ? ' interval' : ' intervals'),
      motorTitle: 'Motor startup response',
      motorBadge: 'Built-in sample',
      tekTitle: 'Tektronix MDO3024 measured rising edges',
      tekBadge: 'Measured Tektronix',
      customTitle: 'Signal comparison',
      motorDesc: 'Aligned to start command rising edge · t = 0',
      alignedTo: label => 'Aligned to ' + label + ' · t = 0',
      relTime: 'Time relative to trigger',
      comparableLabel: dur => ' · Comparable ' + dur,
      gapCount: n => ' · ' + n + (n === 1 ? ' gap' : ' gaps'),
      firstSample: 'first sample',
      nthEdge: (n, edge) => '#' + n + ' ' + (edge === 'rising' ? 'rising edge' : 'falling edge'),
      higherDir: 'Candidate B > Baseline A',
      lowerDir: 'Candidate B < Baseline A',
      waitingData: 'Waiting for valid comparison data.',
      deltaLegend: 'Candidate B − Baseline A',
      limitLegend: 'Tolerance bound',
      intervalLegend: 'Out-of-tolerance',
      triggerLegend: 'Trigger',
      gapLegend: 'Sampling gap',
      canvasAria: isDelta => (isDelta ? 'Deviation curve' : 'Aligned signal curves') + '. Use left/right arrow keys to inspect samples.',
      chartLabels: {
        yDelta: 'Deviation',
        yValue: 'Signal',
        xAxis: 'Time relative to trigger (s)',
        triggerZero: 'Trigger · 0 s',
        peakPrefix: 'Peak '
      },
      errTriggerParams: 'Enter a valid trigger threshold and a positive integer crossing number.',
      errMaxTwoFiles: 'Drop at most two CSV files at once.',
      errFileSize: name => name + ' exceeds the 10 MiB per-file limit.',
      errUtf8: name => name + ' could not be decoded as UTF-8 text.',
      errTekFetch: 'Your browser blocked fetching local sample CSVs over file://. Serve the folder over HTTP or drag samples/tektronix-mdo3024/rising.csv and rising-candidate.csv onto A and B.',
      announcedMotor: 'Loaded motor startup sample.',
      announcedTek: 'Loaded measured Tektronix MDO3024 rising-edge sample.',
      announcedExport: 'Exported standalone HTML report.',
      announcedCheck: 'File loaded — check preamble rows and CSV format.',
      announcedDetected: (presetLabel, count) => 'Auto-detected "' + presetLabel + '" and loaded ' + count + ' CSV file(s).',
      announcedLoadedTwo: 'Loaded two CSV files.',
      announcedLoadedOne: name => 'Loaded ' + name + '.',
      reportTitle: kind => kind === 'motor' ? 'Motor Startup Comparison Report' : kind === 'tektronix' ? 'Tektronix Rising-Edge Comparison Report' : 'Experiment Comparison Report',
      reportMotorBadge: ' · Built-in synthetic sample',
      reportTekBadge: ' · Measured Tektronix MDO3024 sample (CC BY 4.0)',
      reportCharts: { curves: 'Aligned curves', delta: 'Deviation curve' },
      reportChartLegendCurves: 'Teal: Baseline A · Blue: Candidate B · Red region: out-of-tolerance · Yellow: sampling gap · Dashed gray: trigger',
      reportChartLegendDelta: 'Blue: Candidate B − Baseline A · Dashed red: tolerance bound · Red region: out-of-tolerance · Yellow: gap · Dashed gray: trigger',
      reportNoGaps: 'No sampling gaps detected within the overlap.',
      reportGapTitle: n => 'Sampling gaps (' + n + ')',
      reportGapNote: (a, b) => 'Maximum allowed sample interval: A ' + a + ' ms, B ' + b + ' ms. Times are relative to the trigger event.',
      reportGapCols: ['Recording', 'Gap start', 'Gap end'],
      reportParamsTitle: 'Comparison parameters',
      reportPresetTerm: 'Instrument CSV preset',
      reportTriggerTerm: 'Trigger event',
      reportOverlapTerm: 'Overlap window',
      reportOverlapVal: (s, e) => s + ' to ' + e + ' (relative to trigger)',
      reportThreshold: v => ' · threshold ' + v,
      reportFooterNote: 'Deviation = Candidate B − Baseline A. Linear interpolation is evaluated only where both recordings have support. RMSE is time-weighted over comparable duration.',
      reportRmse: 'Time-weighted RMSE',
      reportComparable: 'Comparable duration',
      reportInputDetail: (name, count, skipRows, skipDataRows, columns, event, anchor) =>
        name + ' · ' + count + ' samples<br>Preamble skipped: ' + skipRows + ' · Data rows skipped: ' + skipDataRows +
        ' · Time: ' + columns.time + ' (' + columns.timeUnit + ') · Signal: ' + columns.signal +
        (event.edge === 'first' ? '' : ' · Trigger: ' + columns.trigger) + ' · Original trigger: ' + anchor + ' s'
    }
  };

  const tr = () => I18N[model.lang];
  const formatError = err => (model.lang === 'en' && err?.messageEn) ? err.messageEn : (err?.message || String(err));
  const presetLabel = preset => model.lang === 'en' ? preset.labelEn : preset.label;
  const slotName = side => side === 'a' ? tr().slotA : tr().slotB;
  const unit = () => get('signal-unit').value.trim();
  const unitSuffix = () => unit() ? ' ' + unit() : '';
  const announce = message => { get('status').textContent = message; };
  const selectOption = (value, title) => new Option(title, value);
  const seconds = number => format(number, 3) + ' s';
  const conclusion = result => {
    const dict = tr();
    if (result.intervals.length) return dict.outOfTol;
    if (!result.comparableDuration) return dict.noComparable;
    return result.gaps.length ? dict.withinGap : dict.withinTol;
  };

  function applyLanguage(lang) {
    model.lang = lang === 'en' ? 'en' : 'zh';
    const dict = tr();
    document.documentElement.lang = dict.htmlLang;
    document.title = dict.docTitle;
    const toggle = get('lang-toggle');
    if (toggle) toggle.textContent = dict.toggleLabel;
    for (const node of document.querySelectorAll('[data-i18n]')) {
      const key = node.dataset.i18n;
      if (typeof dict[key] === 'string') node.textContent = dict[key];
    }
    for (const node of document.querySelectorAll('[data-i18n-placeholder]')) {
      const key = node.dataset.i18nPlaceholder;
      if (typeof dict[key] === 'string') node.placeholder = dict[key];
    }
    for (const node of document.querySelectorAll('[data-i18n-aria]')) {
      const key = node.dataset.i18nAria;
      if (typeof dict[key] === 'string') node.setAttribute('aria-label', dict[key]);
    }
    const presetSelect = get('preset');
    if (presetSelect) {
      for (const option of presetSelect.options) {
        const preset = INSTRUMENT_PRESETS[option.value];
        if (preset) option.textContent = presetLabel(preset);
      }
    }
    try { localStorage.setItem('tracelab-lang', model.lang); } catch {}
    showFiles();
    refreshError();
    render();
  }

  let errorRenderer = null;

  function refreshError() {
    const error = get('error');
    const message = typeof errorRenderer === 'function' ? errorRenderer() : (errorRenderer || '');
    error.textContent = message;
    error.hidden = !message;
  }

  function setError(messageOrRenderer = '') {
    errorRenderer = messageOrRenderer || null;
    refreshError();
  }

  function parseSource(side, forcePreset = false) {
    const source = model.sources[side];
    if (!source) return;
    const previous = source.csv?.headers;
    const presetId = get('preset')?.value || 'generic';
    const preset = INSTRUMENT_PRESETS[presetId] ?? INSTRUMENT_PRESETS.generic;
    source.skipRows = get('skip-' + side).valueAsNumber;
    const skipDataInput = get('skip-data-' + side);
    source.skipDataRows = skipDataInput ? skipDataInput.valueAsNumber : (preset.skipDataRows ?? 0);
    try {
      source.csv = parseCSV(source.text, source.skipRows, source.skipDataRows);
      const { headers } = source.csv;
      const headersChanged = !previous || headers.length !== previous.length
        || headers.some((header, index) => header !== previous[index]);
      if (forcePreset || headersChanged) {
        source.columns = guessColumns(headers, presetId);
        if (preset.timeUnit) {
          source.columns.timeUnit = preset.timeUnit;
        }
      }
      source.error = null;
    } catch (error) {
      source.csv = null;
      source.error = error;
    }
  }

  function applyInstrumentPreset(presetId) {
    const preset = INSTRUMENT_PRESETS[presetId] ?? INSTRUMENT_PRESETS.generic;
    for (const side of ['a', 'b']) {
      get('skip-' + side).value = String(preset.skipRows);
      if (get('skip-data-' + side)) get('skip-data-' + side).value = String(preset.skipDataRows);
      if (model.sources[side]) {
        model.sources[side].csv = null;
        parseSource(side, true);
      }
    }
    if (preset.signalUnit) {
      get('signal-unit').value = preset.signalUnit;
      model.unitEdited = true;
    } else {
      model.unitEdited = false;
      get('signal-unit').value = '';
    }
    showFiles();
    recalculate();
  }

  function populateMapping(side) {
    const dict = tr();
    const source = model.sources[side];
    const fieldset = get('mapping-' + side);
    const legend = fieldset.querySelector('legend');
    legend.textContent = slotName(side);
    fieldset.replaceChildren(legend);
    fieldset.disabled = !source?.csv;
    const headers = source?.csv?.headers ?? [];
    const fields = [
      ['time', dict.colTime, headers.map(header => selectOption(header, header))],
      ['signal', dict.colSignal, headers.map(header => selectOption(header, header))],
      ['trigger', dict.colTrigger, [selectOption('', dict.colTriggerSelect), ...headers.map(header => selectOption(header, header))]],
      ['timeUnit', dict.colTimeUnit, [
        selectOption('s', dict.unitS),
        selectOption('ms', dict.unitMs),
        selectOption('us', dict.unitUs),
        selectOption('ns', dict.unitNs)
      ]]
    ];
    for (const [key, title, options] of fields) {
      const label = document.createElement('label');
      label.className = 'field';
      const heading = document.createElement('span');
      heading.textContent = title;
      const select = document.createElement('select');
      select.id = side + '-' + key;
      select.replaceChildren(...options);
      select.value = source?.columns?.[key] ?? '';
      select.addEventListener('change', () => {
        source.columns[key] = select.value;
        recalculate();
      });
      label.append(heading, select);
      fieldset.append(label);
    }
  }

  function showFiles() {
    const dict = tr();
    for (const side of ['a', 'b']) {
      const source = model.sources[side];
      const name = get('name-' + side);
      name.textContent = source?.name ?? dict.importSlot(side);
      name.title = source?.name ?? '';
      const label = model.demo ? dict.sampleSource(model.sampleKind) : dict.localSource;
      get('meta-' + side).textContent = !source ? dict.dropOrClick
        : source.csv ? dict.pointsMeta(source.csv.records.length, label)
          : dict.parseCheckMeta;
      populateMapping(side);
    }
  }

  function eventSettings() {
    const edge = get('edge').value;
    const threshold = get('threshold').valueAsNumber;
    const occurrence = get('occurrence').valueAsNumber;
    if (edge !== 'first' && (!Number.isFinite(threshold) || !Number.isSafeInteger(occurrence) || occurrence < 1)) {
      const err = new Error(I18N.zh.errTriggerParams);
      err.messageEn = I18N.en.errTriggerParams;
      throw err;
    }
    return { edge, threshold, occurrence };
  }

  function eventLabel(event) {
    const dict = tr();
    if (event.edge === 'first') return dict.firstSample;
    return dict.nthEdge(event.occurrence, event.edge);
  }

  function recalculate() {
    setError();
    const firstSample = get('edge').value === 'first';
    get('trigger-parameters').hidden = firstSample;
    for (const side of ['a', 'b']) {
      const triggerSelect = get(side + '-trigger');
      if (triggerSelect) triggerSelect.disabled = firstSample;
    }
    model.result = null;
    model.anchors = null;
    model.cursor = -1;
    model.event = null;
    const { a, b } = model.sources;
    if (!model.unitEdited) {
      const rpm = [a, b].every(source => /rpm/i.test(source?.columns?.signal ?? ''));
      get('signal-unit').value = rpm ? 'rpm' : '';
    }
    const parseSides = ['a', 'b'].filter(side => model.sources[side]?.error);
    if (parseSides.length) {
      setError(() => parseSides.map(side => slotName(side) + ' · ' + formatError(model.sources[side].error)).join(' / '));
    } else if (a && b) {
      try {
        const event = eventSettings();
        const gapInput = get('max-gap');
        const maximum = gapInput.value === '' && !gapInput.validity.badInput ? undefined : gapInput.valueAsNumber / 1000;
        model.event = event;
        const series = {};
        for (const side of ['a', 'b']) {
          const source = model.sources[side];
          try {
            series[side] = prepare(source.csv, source.columns, event, maximum);
          } catch (error) {
            const wrapped = new Error(slotName(side) + ' · ' + error.message);
            wrapped._render = () => slotName(side) + ' · ' + formatError(error);
            throw wrapped;
          }
        }
        const tolerance = get('tolerance').valueAsNumber;
        model.result = compare(series.a, series.b, tolerance);
        model.result.gapLimits = { a: series.a.maxSampleGap, b: series.b.maxSampleGap };
        model.anchors = { a: series.a.triggerTime, b: series.b.triggerTime };
      } catch (error) {
        setError(() => (typeof error._render === 'function' ? error._render() : formatError(error)));
      }
    }
    render();
  }

  function loadDemo() {
    importEpoch++;
    if (get('preset')) get('preset').value = 'generic';
    for (const side of ['a', 'b']) {
      get('skip-' + side).value = '0';
      if (get('skip-data-' + side)) get('skip-data-' + side).value = '0';
      model.sources[side] = {
        name: side === 'a' ? 'motor-baseline.csv' : 'motor-v2.csv',
        text: motorCSV(side === 'b')
      };
      parseSource(side, true);
    }
    model.demo = true;
    model.sampleKind = 'motor';
    model.view = 'curves';
    model.unitEdited = false;
    get('edge').value = 'rising';
    get('threshold').value = '0.5';
    get('occurrence').value = '1';
    get('tolerance').value = '50';
    get('max-gap').value = '';
    get('advanced').open = false;
    showFiles();
    recalculate();
    announce(tr().announcedMotor);
  }

  async function loadTektronixSample() {
    const epoch = ++importEpoch;
    try {
      const files = ['rising.csv', 'rising-candidate.csv'];
      const responses = await Promise.all(files.map(name => fetch('./samples/tektronix-mdo3024/' + name)));
      if (epoch !== importEpoch) return;
      if (responses.some(res => !res.ok)) throw new Error('HTTP error');
      const texts = await Promise.all(responses.map(res => res.text()));
      if (epoch !== importEpoch) return;
      const detected = detectPreset(texts[0]) ?? 'tektronix-mdo';
      const preset = INSTRUMENT_PRESETS[detected];
      if (get('preset')) get('preset').value = preset.id;
      for (const [index, side] of ['a', 'b'].entries()) {
        get('skip-' + side).value = String(preset.skipRows);
        if (get('skip-data-' + side)) get('skip-data-' + side).value = String(preset.skipDataRows);
        model.sources[side] = { name: files[index], text: texts[index] };
        parseSource(side, true);
      }
      model.demo = true;
      model.sampleKind = 'tektronix';
      model.view = 'curves';
      model.unitEdited = true;
      get('signal-unit').value = 'V';
      get('edge').value = 'rising';
      get('threshold').value = '2.5';
      get('occurrence').value = '1';
      get('tolerance').value = '0.4';
      get('max-gap').value = '';
      get('advanced').open = false;
      showFiles();
      recalculate();
      announce(tr().announcedTek);
    } catch {
      if (epoch === importEpoch) setError(() => tr().errTekFetch);
    }
  }

  function intervalCells(interval) {
    const dict = tr();
    return [
      seconds(interval.start),
      seconds(interval.end),
      seconds(interval.end - interval.start),
      signed(interval.peak.delta, 2) + unitSuffix(),
      interval.sign > 0 ? dict.higherDir : dict.lowerDir
    ];
  }

  function showIntervals(result) {
    const dict = tr();
    const tbody = get('intervals');
    const rows = document.createDocumentFragment();
    if (!result?.intervals.length) {
      const row = document.createElement('tr');
      const cell = row.insertCell();
      cell.colSpan = 5;
      cell.textContent = result ? conclusion(result) + (model.lang === 'zh' ? '。' : '.') : dict.waitingData;
      rows.append(row);
    } else {
      for (const interval of result.intervals) {
        const row = document.createElement('tr');
        intervalCells(interval).forEach((value, index) => {
          const cell = row.insertCell();
          cell.textContent = value;
          if (index === 3) cell.className = 'peak';
        });
        rows.append(row);
      }
    }
    tbody.replaceChildren(rows);
  }

  function render() {
    const dict = tr();
    const result = model.result;
    const count = result?.intervals.length;
    const stat = get('result-stat');
    const clean = result && !count && !result.gaps.length;
    stat.textContent = result ? conclusion(result) : dict.pending;
    stat.className = 'metric-value result' + (count ? ' bad' : clean ? ' good' : '');
    const icon = get('result-icon');
    icon.setAttribute('href', clean ? '#i-check' : '#i-alert');
    icon.closest('.metric-icon').classList.toggle('green', Boolean(clean));
    get('result-count').textContent = result ? dict.intervalCount(count) : '';
    get('peak-stat').textContent = result?.peak ? signed(result.peak.delta, 1) : '—';
    get('duration-stat').textContent = result ? format(result.duration, 3) : '—';
    const tolerance = get('tolerance').valueAsNumber;
    get('tolerance-stat').textContent = Number.isFinite(tolerance) && tolerance >= 0 ? '±' + format(tolerance, 3) : '—';
    get('tolerance-unit').textContent = unit();
    document.querySelectorAll('.signal-unit').forEach(element => { element.textContent = unit(); });
    get('interval-count').textContent = result ? count : '—';
    get('chart-title').textContent = model.sampleKind === 'motor' ? dict.motorTitle
      : model.sampleKind === 'tektronix' ? dict.tekTitle : dict.customTitle;
    const badge = get('demo-badge');
    badge.hidden = !model.demo;
    badge.textContent = model.sampleKind === 'tektronix' ? dict.tekBadge : dict.motorBadge;
    get('chart-description').textContent = model.sampleKind === 'motor' && model.event?.edge === 'rising' && model.event.occurrence === 1
      ? dict.motorDesc
      : model.event ? dict.alignedTo(eventLabel(model.event)) : dict.relTime;
    if (result) {
      get('chart-description').textContent += dict.comparableLabel(seconds(result.comparableDuration)) +
        (result.gaps.length ? dict.gapCount(result.gaps.length) : '') +
        (result.rmse === null ? '' : ' · RMSE ' + format(result.rmse, 3) + unitSuffix());
    }
    get('anchor-details').hidden = !model.anchors;
    if (model.anchors) {
      for (const side of ['a', 'b']) get('anchor-' + side).textContent = format(model.anchors[side], 4) + ' s';
    }
    get('export').disabled = !result;
    get('chart-empty').hidden = Boolean(result);
    canvas.tabIndex = result?.points.length ? 0 : -1;
    showIntervals(result);
    showView();
  }

  function showView() {
    const dict = tr();
    const deltaView = model.view === 'delta';
    get('curves-tab').setAttribute('aria-pressed', String(!deltaView));
    get('delta-tab').setAttribute('aria-pressed', String(deltaView));
    canvas.setAttribute('aria-label', dict.canvasAria(deltaView));
    const legend = get('legend');
    const entries = deltaView
      ? [['legend-line candidate', dict.deltaLegend], ['legend-line limit', dict.limitLegend]]
      : [['legend-line baseline', dict.slotA], ['legend-line candidate', dict.slotB]];
    entries.push(['legend-area', dict.intervalLegend], ['legend-line trigger', dict.triggerLegend]);
    if (model.result?.gaps.length) entries.push(['legend-area gap', dict.gapLegend]);
    legend.replaceChildren(...entries.map(([className, label]) => {
      const entry = document.createElement('span');
      const marker = document.createElement('i');
      marker.className = className;
      entry.append(marker, label);
      return entry;
    }));
    scheduleDraw();
  }

  function scheduleDraw() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      const point = model.result?.points[model.cursor];
      model.geometry = draw(canvas, model.result, {
        width, height, ratio: Math.min(window.devicePixelRatio || 1, 2),
        view: model.view, unit: unit(), cursor: point, labels: tr().chartLabels
      });
      tip.hidden = !point || !model.geometry;
      if (!tip.hidden) {
        tip.textContent = 't  ' + seconds(point.t) + '\nA  ' + format(point.a, 2) + unitSuffix() +
          '\nB  ' + format(point.b, 2) + unitSuffix() + '\nΔ  ' + signed(point.delta, 2) + unitSuffix();
        const px = model.geometry.x(point.t);
        const maxLeft = width - tip.offsetWidth - 2;
        tip.style.left = Math.max(2, Math.min(maxLeft, px + 13)) + 'px';
        tip.style.top = model.geometry.top + 26 + 'px';
      }
    });
  }

  function setCursor(index, keyboard = false) {
    if (index === model.cursor) return;
    model.cursor = index;
    scheduleDraw();
    if (keyboard && index >= 0) {
      const point = model.result.points[index];
      announce(seconds(point.t) + ', A ' + format(point.a, 2) + ', B ' + format(point.b, 2) +
        ', Δ ' + signed(point.delta, 2) + unitSuffix());
    }
  }

  function closestPoint(points, time) {
    let left = 0;
    let right = points.length - 1;
    while (right - left > 1) {
      const middle = Math.floor((left + right) / 2);
      if (points[middle].t < time) left = middle;
      else right = middle;
    }
    return time - points[left].t < points[right].t - time ? left : right;
  }

  async function openFile(file) {
    if (file.size > maxFileSize) {
      const err = new Error(I18N.zh.errFileSize(file.name));
      err.messageEn = I18N.en.errFileSize(file.name);
      throw err;
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      return { name: file.name, text };
    } catch (error) {
      if (error instanceof TypeError) {
        const err = new Error(I18N.zh.errUtf8(file.name));
        err.messageEn = I18N.en.errUtf8(file.name);
        throw err;
      }
      throw new Error(file.name + ' · ' + error.message);
    }
  }

  function queueImport(files, side) {
    if (!files.length) return;
    if (files.length > 2) {
      setError(() => tr().errMaxTwoFiles);
      return;
    }
    const epoch = importEpoch;
    importQueue = importQueue.then(async () => {
      if (epoch !== importEpoch) return;
      try {
        const sources = await Promise.all(files.map(openFile));
        if (epoch !== importEpoch) return;
        const wasDemo = model.demo;
        if (wasDemo) {
          model.demo = false;
          model.sampleKind = null;
          model.sources = { a: null, b: null };
          model.view = 'curves';
          model.unitEdited = false;
          get('tolerance').value = '';
        }
        const slots = sources.length === 2 ? ['a', 'b']
          : [side ?? (model.sources.a && !model.sources.b ? 'b' : 'a')];
        const detectedList = sources.map(src => detectPreset(src.text));
        const detected = detectedList[0] && detectedList.every(id => id === detectedList[0]) ? detectedList[0] : null;
        if (detected) {
          const preset = INSTRUMENT_PRESETS[detected];
          if (get('preset')) get('preset').value = detected;
          for (const slot of slots) {
            get('skip-' + slot).value = String(preset.skipRows);
            if (get('skip-data-' + slot)) get('skip-data-' + slot).value = String(preset.skipDataRows);
          }
          if (preset.signalUnit && (wasDemo || !model.unitEdited)) {
            get('signal-unit').value = preset.signalUnit;
            model.unitEdited = true;
          }
        } else if (wasDemo) {
          if (get('preset')) get('preset').value = 'generic';
          for (const s of ['a', 'b']) {
            get('skip-' + s).value = '0';
            if (get('skip-data-' + s)) get('skip-data-' + s).value = '0';
          }
        }
        for (const [index, slot] of slots.entries()) {
          model.sources[slot] = sources[index];
          parseSource(slot, Boolean(detected));
        }
        const { a, b } = model.sources;
        const invalidInput = [a, b].some(source => source?.error);
        const needsTrigger = get('edge').value !== 'first' && [a, b].some(source => source?.csv && !source.columns.trigger);
        if (invalidInput || needsTrigger) get('advanced').open = true;
        showFiles();
        recalculate();
        const dict = tr();
        announce(invalidInput ? dict.announcedCheck
          : detected ? dict.announcedDetected(presetLabel(INSTRUMENT_PRESETS[detected]), sources.length)
          : sources.length === 2 ? dict.announcedLoadedTwo : dict.announcedLoadedOne(sources[0].name));
      } catch (error) {
        if (epoch === importEpoch) setError(() => formatError(error));
      }
    });
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function exportReport() {
    const result = model.result;
    if (!result) return;
    const dict = tr();
    const created = new Date();
    const title = dict.reportTitle(model.sampleKind);
    const html = escapeHTML;
    const rows = result.intervals.map(interval =>
      '<tr>' + intervalCells(interval).map(value => '<td>' + html(value) + '</td>').join('') + '</tr>'
    ).join('') || '<tr><td colspan="5">' + html(conclusion(result)) + '</td></tr>';
    const gapRows = result.gaps.map(gap =>
      '<tr><td>' + gap.source + '</td><td>' + seconds(gap.start) + '</td><td>' + seconds(gap.end) + '</td></tr>'
    ).join('') || '<tr><td colspan="3">' + html(dict.reportNoGaps) + '</td></tr>';
    const charts = ['curves', 'delta'].map(view => {
      const image = document.createElement('canvas');
      const label = dict.reportCharts[view];
      draw(image, result, { width: 1000, height: 360, ratio: 2, view, unit: unit(), labels: dict.chartLabels });
      const legendText = view === 'curves' ? dict.reportChartLegendCurves : dict.reportChartLegendDelta;
      return '<section><h2>' + html(label) + '</h2><img alt="' + html(label) + '" src="' + image.toDataURL() + '">' +
        '<p class="legend">' + html(legendText) + '</p></section>';
    }).join('');
    const presetId = get('preset')?.value || 'generic';
    const preset = INSTRUMENT_PRESETS[presetId] ?? INSTRUMENT_PRESETS.generic;
    const inputs = ['a', 'b'].map(side => {
      const { name, csv, columns, skipRows, skipDataRows = 0 } = model.sources[side];
      return '<dt>' + html(slotName(side)) + '</dt><dd>' +
        dict.reportInputDetail(html(name), csv.records.length, skipRows, skipDataRows,
          { time: html(columns.time), timeUnit: html(columns.timeUnit), signal: html(columns.signal), trigger: html(columns.trigger) },
          model.event, format(model.anchors[side], 4)) + '</dd>';
    }).join('');
    const eventText = eventLabel(model.event) +
      (model.event.edge === 'first' ? '' : dict.reportThreshold(format(model.event.threshold, 4)));
    const locale = model.lang === 'en' ? 'en-US' : 'zh-CN';
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai' }).format(created);
    const sampleBadge = model.sampleKind === 'motor' ? dict.reportMotorBadge
      : model.sampleKind === 'tektronix' ? dict.reportTekBadge : '';
    const markup = `<!doctype html>
<html lang="${dict.htmlLang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(title)}</title>
<style>
*{box-sizing:border-box}body{background:#f5f7fb;color:#17253a;font:14px/1.6 system-ui,sans-serif;margin:0;padding:24px}
main{max-width:1050px;margin:auto}header{padding:8px 0 16px}h1,h2,p{margin:0}h1{font-size:29px}h2{font-size:17px}
.brand{font-weight:750;color:#245cde}header p:last-child,.legend{color:#52657f}.lede{margin-top:8px}
section,.metrics>div{background:white;border:1px solid #e1e8f0;border-radius:10px;padding:15px;margin:0 0 12px}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(138px,1fr));gap:10px}.metrics span{display:block;color:#52657f}
.metrics strong{font-size:19px}.bad{color:#ae2e40}.good{color:#087248}img{display:block;width:100%;height:auto}
.table-container{overflow-x:auto}table{width:100%;border-collapse:collapse;margin-top:9px;text-align:left}
th,td{padding:8px;white-space:nowrap;border-bottom:1px solid #e8edf4}th{background:#f5f7fb}dl{margin:8px 0}dt{font-weight:700}dd{margin:0 0 8px;overflow-wrap:anywhere}
@media print{body{background:white;padding:0}section,.metrics>div{break-inside:avoid}}
</style>
<main><header><p class="brand">TraceLab</p><h1>${html(title)}</h1>
<p class="lede"><time datetime="${created.toISOString()}">${date} (UTC+8)</time>${html(sampleBadge)}</p></header>
<div class="metrics">
<div><span>${html(dict.metricResult)}</span><strong class="${result.intervals.length ? 'bad' : result.gaps.length ? '' : 'good'}">${html(conclusion(result))}</strong></div>
<div><span>${html(dict.metricPeak)}</span><strong>${result.peak ? html(signed(result.peak.delta, 2) + unitSuffix()) : '—'}</strong></div>
<div><span>${html(dict.reportRmse)}</span><strong>${result.rmse === null ? '—' : html(format(result.rmse, 3) + unitSuffix())}</strong></div>
<div><span>${html(dict.metricDuration)}</span><strong>${seconds(result.duration)}</strong></div>
<div><span>${html(dict.reportComparable)}</span><strong>${seconds(result.comparableDuration)}</strong></div>
<div><span>${html(dict.metricTolerance)}</span><strong>${html('±' + format(result.tolerance, 4) + unitSuffix())}</strong></div>
</div>
${charts}
<section><h2>${html(dict.intervalTitle)} (${result.intervals.length})</h2><div class="table-container"><table>
<thead><tr><th>${html(dict.colStart)}</th><th>${html(dict.colEnd)}</th><th>${html(dict.colDuration)}</th><th>${html(dict.colPeak)}</th><th>${html(dict.colDirection)}</th></tr></thead>
<tbody>${rows}</tbody></table></div></section>
<section><h2>${html(dict.reportGapTitle(result.gaps.length))}</h2><p>${html(dict.reportGapNote(format(result.gapLimits.a * 1000, 3), format(result.gapLimits.b * 1000, 3)))}</p>
<div class="table-container"><table><thead><tr><th>${html(dict.reportGapCols[0])}</th><th>${html(dict.reportGapCols[1])}</th><th>${html(dict.reportGapCols[2])}</th></tr></thead>
<tbody>${gapRows}</tbody></table></div></section>
<section><h2>${html(dict.reportParamsTitle)}</h2><dl><dt>${html(dict.reportPresetTerm)}</dt><dd>${html(presetLabel(preset))} (${html(preset.id)})</dd>${inputs}
<dt>${html(dict.reportTriggerTerm)}</dt><dd>${html(eventText)}</dd><dt>${html(dict.reportOverlapTerm)}</dt><dd>${html(dict.reportOverlapVal(seconds(result.start), seconds(result.end)))}</dd></dl>
<p>${html(dict.reportFooterNote)}</p></section></main></html>`;
    const url = URL.createObjectURL(new Blob([markup], { type: 'text/html;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = model.sampleKind === 'motor' ? 'tracelab-motor-report.html'
      : model.sampleKind === 'tektronix' ? 'tracelab-tektronix-report.html'
      : 'tracelab-report-' + created.toISOString().slice(0, 10) + '.html';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce(dict.announcedExport);
  }

  for (const side of ['a', 'b']) {
    const button = get('drop-' + side);
    const input = get('input-' + side);
    button.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      queueImport(Array.from(input.files), side);
      input.value = '';
    });
    for (const id of ['skip-' + side, 'skip-data-' + side]) {
      get(id)?.addEventListener('change', () => {
        parseSource(side);
        showFiles();
        recalculate();
      });
    }
    button.addEventListener('dragover', event => {
      if (event.dataTransfer.types.includes('Files')) button.classList.add('drag-over');
    });
    button.addEventListener('dragleave', event => {
      if (!button.contains(event.relatedTarget)) button.classList.remove('drag-over');
    });
  }
  document.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    document.body.classList.add('dragging-files');
  });
  document.addEventListener('dragleave', event => {
    if (!event.relatedTarget) document.body.classList.remove('dragging-files');
  });
  document.addEventListener('drop', event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    document.body.classList.remove('dragging-files');
    const zone = event.target.closest('.file-drop');
    for (const button of document.querySelectorAll('.file-drop')) button.classList.remove('drag-over');
    queueImport(Array.from(event.dataTransfer.files), zone?.id.slice(-1));
  });
  canvas.addEventListener('pointermove', event => {
    const geom = model.geometry;
    if (!geom || !model.result?.points.length) return;
    if (event.offsetX < geom.left || event.offsetX > geom.right || event.offsetY < geom.top || event.offsetY > geom.bottom) {
      setCursor(-1);
      return;
    }
    const time = geom.timeAt(event.offsetX);
    const points = model.result.points;
    const index = closestPoint(points, time);
    const leftGap = points[index].t > time && points[index].breakBefore;
    const rightGap = points[index].t < time && (points[index + 1]?.breakBefore ?? true);
    setCursor(leftGap || rightGap ? -1 : index);
  });
  canvas.addEventListener('pointerleave', () => setCursor(-1));
  canvas.addEventListener('blur', () => setCursor(-1));
  canvas.addEventListener('keydown', event => {
    if (!model.result?.points.length || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const last = model.result.points.length - 1;
    let target = model.cursor + (event.key === 'ArrowLeft' ? -1 : 1);
    if (event.key === 'Home') target = 0;
    if (event.key === 'End') target = last;
    setCursor(Math.max(0, Math.min(last, target)), true);
  });
  for (const id of ['edge', 'threshold', 'occurrence', 'tolerance', 'max-gap']) get(id).addEventListener('change', recalculate);
  get('preset')?.addEventListener('change', event => applyInstrumentPreset(event.target.value));
  get('signal-unit').addEventListener('input', () => { model.unitEdited = true; render(); });
  get('curves-tab').addEventListener('click', () => { model.view = 'curves'; showView(); });
  get('delta-tab').addEventListener('click', () => { model.view = 'delta'; showView(); });
  get('load-demo').addEventListener('click', loadDemo);
  get('load-tektronix')?.addEventListener('click', loadTektronixSample);
  get('export').addEventListener('click', exportReport);
  get('open-guide').addEventListener('click', () => get('guide').showModal());
  get('lang-toggle')?.addEventListener('click', () => applyLanguage(model.lang === 'zh' ? 'en' : 'zh'));
  new ResizeObserver(scheduleDraw).observe(stage);

  let initialLang = 'zh';
  try {
    const queryLang = new URLSearchParams(window.location.search).get('lang');
    const saved = localStorage.getItem('tracelab-lang');
    if (queryLang === 'en' || queryLang === 'zh') initialLang = queryLang;
    else if (saved === 'en' || saved === 'zh') initialLang = saved;
  } catch {}
  loadDemo();
  if (initialLang !== 'zh') applyLanguage(initialLang);
})();
