import {
  trendPoints as trendPointsFor,
  compareReports,
  compareValues,
  comparisonKey,
  fileProblem,
  formatDelta,
  groupReadings,
  compareLines,
  healthInsights,
  panelSummaries,
  pointsInWindow,
  rangePosition,
  isFileNameTitle,
  panelTrends,
  rangeChanged,
  suggestTitle,
  testPanel,
  rangeFlag,
  reportTrends,
  sharedReferenceRange,
  timelineGroups,
  trendPoints,
  unitKey,
} from './medicalReadings';

let nextId = 1;
function reading(fields) {
  nextId += 1;
  return {
    id: nextId, testKey: 'hemoglobin', testName: 'Hemoglobin', value: '13.5', valueNum: 13.5, unit: 'g/dL',
    referenceRange: '13.0 - 17.0', refLow: 13, refHigh: 17, date: '2024-03-12', source: 'extracted',
    isVerified: true, reportId: 1, createdAt: '2024-03-12T00:00:00Z', ...fields,
  };
}

test('groups readings by test and orders them newest first', () => {
  const series = groupReadings([
    reading({ value: '12.9', valueNum: 12.9, date: '2023-01-05' }),
    reading({ value: '13.5', valueNum: 13.5, date: '2024-03-12' }),
    reading({ testKey: 'tsh', testName: 'TSH', value: '2.1', valueNum: 2.1, unit: 'mIU/L', date: '2024-03-12' }),
  ]);
  expect(series.map((item) => item.testName)).toEqual(['Hemoglobin', 'TSH']);
  const [hemoglobin] = series;
  expect(hemoglobin.latest.value).toBe('13.5');
  expect(hemoglobin.previous.value).toBe('12.9');
  expect(formatDelta(hemoglobin.comparison, hemoglobin.unit)).toBe('+0.6 g/dL');
});

test('never compares results recorded in different units', () => {
  const series = groupReadings([
    reading({ value: '13.5', valueNum: 13.5, unit: 'g/dL', date: '2024-03-12' }),
    reading({ value: '129', valueNum: 129, unit: 'g/L', date: '2025-01-20' }),
  ]);
  expect(series).toHaveLength(2);
  expect(series.every((item) => item.previous === null)).toBe(true);
  expect(series.find((item) => item.unit === 'g/L').otherUnits).toEqual(['g/dL']);
  expect(compareValues(reading({ unit: 'g/L' }), reading({ unit: 'g/dL' })))
    .toEqual({ delta: null, reason: 'Different units — not compared' });
});

test('units match only when written the same way apart from case and micro sign', () => {
  expect(unitKey('µg/dL')).toBe(unitKey('ug/dl'));
  expect(unitKey('mg/dL')).not.toBe(unitKey('mmol/L'));
});

test('does not compare values that are not plain numbers', () => {
  const result = compareValues(reading({ value: '<0.5', valueNum: null }), reading({ value: '0.7', valueNum: 0.7 }));
  expect(result.delta).toBeNull();
  expect(result.reason).toMatch(/not a plain number/i);
});

test('different tests are never merged', () => {
  const series = groupReadings([
    reading({ testKey: 'hemoglobin', testName: 'Hemoglobin' }),
    reading({ testKey: 'hematocrit', testName: 'Hematocrit' }),
  ]);
  expect(series).toHaveLength(2);
});

test('undated readings never count as the latest result', () => {
  const [series] = groupReadings([
    reading({ value: '15', valueNum: 15, date: null }),
    reading({ value: '13.5', valueNum: 13.5, date: '2024-03-12' }),
  ]);
  expect(series.latest.value).toBe('13.5');
});

test('trend points skip undated and non-numeric results without filling gaps', () => {
  const [series] = groupReadings([
    reading({ value: '12.9', valueNum: 12.9, date: '2022-01-01' }),
    reading({ value: 'see note', valueNum: null, date: '2023-01-01' }),
    reading({ value: '13.5', valueNum: 13.5, date: '2024-06-01' }),
    reading({ value: '14', valueNum: 14, date: null }),
  ]);
  const { points, skipped } = trendPoints(series);
  expect(points.map((point) => point.date)).toEqual(['2022-01-01', '2024-06-01']);
  expect(skipped).toBe(2);
});

test('a reference band is used only when every result has the same range', () => {
  const same = trendPoints(groupReadings([reading({ date: '2023-01-01' }), reading({ date: '2024-01-01' })])[0]).points;
  expect(sharedReferenceRange(same)).toEqual({ low: 13, high: 17, text: '13.0 - 17.0' });
  const different = trendPoints(groupReadings([
    reading({ date: '2023-01-01' }), reading({ date: '2024-01-01', refLow: 12, referenceRange: '12 - 17' }),
  ])[0]).points;
  expect(sharedReferenceRange(different)).toBeNull();
});

test('compares two reports test by test, later minus earlier', () => {
  const rows = compareReports(
    [reading({ value: '12.9', valueNum: 12.9 }), reading({ testKey: 'tsh', testName: 'TSH', value: '2.4', valueNum: 2.4, unit: 'mIU/L' })],
    [reading({ value: '13.5', valueNum: 13.5 }), reading({ testKey: 'vitamin d', testName: 'Vitamin D', value: '32', valueNum: 32, unit: 'ng/mL' })],
  );
  expect(rows.map((row) => row.testName)).toEqual(['Hemoglobin', 'TSH', 'Vitamin D']);
  expect(formatDelta(rows[0].comparison, 'g/dL')).toBe('+0.6 g/dL');
  expect(rows[1].second).toBeNull();
});

test('formats decreases and no change without judging them', () => {
  expect(formatDelta({ delta: -0.3, decimals: 1 }, 'mIU/L')).toBe('−0.3 mIU/L');
  expect(formatDelta({ delta: 0, decimals: 0 }, 'ng/mL')).toBe('No change (ng/mL)');
});

test('timeline groups reports by year, newest first', () => {
  const groups = timelineGroups([
    { id: 1, reportDate: '2023-05-01' }, { id: 2, reportDate: '2024-01-02' }, { id: 3, reportDate: null, uploadedAt: '2024-07-01T10:00:00Z' },
  ]);
  expect(groups.map((group) => [group.year, group.reports.map((item) => item.id)])).toEqual([['2024', [3, 2]], ['2023', [1]]]);
});

test('rejects unsupported and oversized files before upload', () => {
  expect(fileProblem({ name: 'notes.docx', size: 10 })).toMatch(/PDF, JPG and PNG/);
  expect(fileProblem({ name: 'scan.pdf', size: 16 * 1024 * 1024 })).toMatch(/15 MB/);
  expect(fileProblem({ name: 'scan.JPG', size: 100 })).toBeNull();
});

test('matches common names for the same test, but not different tests', () => {
  expect(comparisonKey('LDL, Calculation')).toBe(comparisonKey('LDL Cholesterol'));
  expect(comparisonKey('ldl-c')).toBe(comparisonKey('LDL'));
  expect(comparisonKey('Cholesterol/HDL Ratio')).toBe(comparisonKey('Chol/HDL Ratio'));
  expect(comparisonKey('Haemoglobin')).toBe(comparisonKey('Hemoglobin'));
  expect(comparisonKey('SGPT')).toBe(comparisonKey('ALT'));
  expect(comparisonKey('Serum Creatinine')).toBe(comparisonKey('Creatinine'));
  expect(comparisonKey('HDL')).not.toBe(comparisonKey('LDL'));
  expect(comparisonKey('Bilirubin Total')).not.toBe(comparisonKey('Bilirubin Direct'));
  expect(comparisonKey('LDL Chol Calc (NIH)')).toBe(comparisonKey('LDL, Calculation'));
  expect(comparisonKey('Carbon Dioxide, Total')).toBe(comparisonKey('CO2'));
  expect(comparisonKey('MCHC')).toBe(comparisonKey('Mean Cell Hemoglobin Concentration'));
  expect(comparisonKey('MCH')).not.toBe(comparisonKey('MCHC'));
  expect(comparisonKey('T4, Free')).toBe(comparisonKey('Free T4'));
  expect(comparisonKey('Hemoglobin A1C, Percent')).toBe(comparisonKey('HbA1c'));
  expect(unitKey('mL/min/1.73')).toBe(unitKey('mL/min/1.73m2'));
});

test('groups differently named results for the same test into one series', () => {
  const series = groupReadings([
    reading({ testKey: 'ldl, calculation', testName: 'LDL, Calculation', value: '137', valueNum: 137, unit: 'mg/dL', date: '2024-11-18' }),
    reading({ testKey: 'ldl cholesterol', testName: 'LDL Cholesterol', value: '164', valueNum: 164, unit: 'mg/dL', date: '2026-11-04' }),
  ]);
  expect(series).toHaveLength(1);
  expect(series[0].otherNames).toEqual(['LDL, Calculation']);
  expect(series[0].testKeys.split('\n')).toEqual(['ldl cholesterol', 'ldl, calculation']);
  expect(formatDelta(series[0].comparison, 'mg/dL')).toBe('+27 mg/dL');
});

test('uses the printed flag, or works one out from the range', () => {
  expect(rangeFlag(reading({ flag: 'H' }))).toMatchObject({ label: 'High', printed: true });
  expect(rangeFlag(reading({ flag: '', value: '229', valueNum: 229, refLow: 0, refHigh: 199 }))).toMatchObject({ label: 'High', printed: false });
  expect(rangeFlag(reading({ flag: '', value: '41', valueNum: 41, refLow: 45, refHigh: null }))).toMatchObject({ label: 'Low', printed: false });
  expect(rangeFlag(reading({ flag: '', value: '139', valueNum: 139, refLow: 0, refHigh: 149 }))).toBeNull();
});

test('lines up a report with every other result for its tests', () => {
  const lipid = (fields) => reading({ unit: 'mg/dL', refLow: 0, refHigh: 199, ...fields });
  const past = [
    lipid({ reportId: 1, testKey: 'cholesterol', testName: 'Cholesterol', value: '207', valueNum: 207, date: '2024-11-18' }),
    lipid({ reportId: 2, testKey: 'total cholesterol', testName: 'Total Cholesterol', value: '208', valueNum: 208, date: '2025-10-06' }),
    lipid({ reportId: 2, testKey: 'tsh', testName: 'TSH', unit: 'mIU/L', value: '2', valueNum: 2, date: '2025-10-06' }),
  ];
  const current = [lipid({ reportId: 3, testKey: 'cholesterol', testName: 'Cholesterol', value: '229', valueNum: 229, date: '2026-11-04' })];
  const { rows, columns, pastCount } = reportTrends(current, past, 3);
  expect(rows).toHaveLength(1);
  expect(columns.map((column) => [column.date, column.isThisReport])).toEqual([
    ['2024-11-18', false], ['2025-10-06', false], ['2026-11-04', true],
  ]);
  expect(rows[0].previous.value).toBe('208');
  expect(formatDelta(rows[0].comparison, 'mg/dL')).toBe('+21 mg/dL');
  expect(pastCount).toBe(2);
});

test('a result repeated in several reports is counted once', () => {
  const ldl = (fields) => reading({ testKey: 'ldl, calculation', testName: 'LDL, Calculation', unit: 'mg/dL', refLow: 0, refHigh: 100, ...fields });
  const series = groupReadings([
    ldl({ id: 101, reportId: 7, reportTitle: 'Lipid Nov 2024', reportDate: '2024-11-18', value: '137', valueNum: 137, date: '2024-11-18' }),
    ldl({ id: 102, reportId: 5, reportTitle: 'Lipid Oct 2025', reportDate: '2025-10-06', value: '137', valueNum: 137, date: '2024-11-18' }),
    ldl({ id: 103, reportId: 6, reportTitle: 'Lipid Nov 2026', reportDate: '2026-11-04', value: '137', valueNum: 137, date: '2024-11-18' }),
    ldl({ id: 104, reportId: 6, reportTitle: 'Lipid Nov 2026', reportDate: '2026-11-04', value: '164', valueNum: 164, date: '2026-11-04' }),
  ]);
  expect(series).toHaveLength(1);
  expect(series[0].readings.map((item) => item.value)).toEqual(['164', '137']);
  // The copy from the report made on that date is the one kept.
  expect(series[0].readings[1].reportId).toBe(7);
  expect(series[0].readings[1].copies.map((item) => item.reportId).sort()).toEqual([5, 6]);
  expect(formatDelta(series[0].comparison, 'mg/dL')).toBe('+27 mg/dL');

  // Inside the Nov 2026 report, its own copy of the 2024 result is shown.
  const current = [ldl({ id: 104, reportId: 6, value: '164', valueNum: 164, date: '2026-11-04' }),
    ldl({ id: 103, reportId: 6, value: '137', valueNum: 137, date: '2024-11-18' })];
  const { rows, columns } = reportTrends(current, series[0].readings.flatMap((item) => [item, ...(item.copies || [])]), 6);
  expect(rows).toHaveLength(1);
  expect(rows[0].cells.get('2024-11-18').id).toBe(103);
  expect(columns.every((column) => column.isThisReport)).toBe(true);
});

test('points out results outside their range, retests due and steady trends', () => {
  const series = groupReadings([
    reading({ testKey: 'vitamin d', testName: 'Vitamin D', unit: 'ng/mL', value: '11', valueNum: 11, refLow: 30, refHigh: 100, flag: 'Low', date: '2024-11-18' }),
    ...[['2023-10-09', 89], ['2024-11-18', 137], ['2025-10-06', 142], ['2026-11-04', 164]].map(([date, value]) =>
      reading({ testKey: 'ldl', testName: 'LDL', unit: 'mg/dL', value: String(value), valueNum: value, refLow: 0, refHigh: 100, date })),
    ...[['2023-10-09', 5.3], ['2024-11-18', 5.2]].map(([date, value]) =>
      reading({ testKey: 'hba1c', testName: 'HbA1c', unit: '%', value: String(value), valueNum: value, refLow: 4, refHigh: 5.6, date })),
  ]);
  const insights = healthInsights(series, '2026-12-03');
  expect(insights.map((item) => item.series.testName)).toEqual(['Vitamin D', 'LDL']);
  const [vitaminD, ldl] = insights;
  expect(vitaminD).toMatchObject({ months: 24, retestDue: true, trend: null });
  expect(vitaminD.flag.label).toBe('Low');
  expect(ldl.retestDue).toBe(false);
  expect(ldl.trend).toMatchObject({ direction: 'rising', count: 4 });
  expect(formatDelta(ldl.trend.comparison, 'mg/dL')).toBe('+75 mg/dL');
});

test('sorts tests into panels and lines up every date', () => {
  expect(testPanel('LDL, Calculation').name).toBe('Lipid panel');
  expect(testPanel('Hematocrit').name).toBe('Blood count (CBC)');
  expect(testPanel('Hemoglobin A1c').name).toBe('Blood sugar');
  expect(testPanel('Sodium').name).toBe('Kidney, liver & electrolytes');
  expect(testPanel('T4, Free').name).toBe('Thyroid');
  expect(testPanel('Vitamin D 25-Hydroxy').name).toBe('Vitamins & minerals');
  expect(testPanel('Intrinsic Factor Abs, Serum').name).toBe('Other tests');
  const panels = panelTrends(groupReadings([
    reading({ value: '12.9', valueNum: 12.9, date: '2023-01-05' }),
    reading({ value: '13.5', valueNum: 13.5, date: '2024-03-12' }),
    reading({ testKey: 'tsh', testName: 'TSH', unit: 'mIU/L', value: '2.1', valueNum: 2.1, date: '2024-03-12' }),
  ]));
  expect(panels.map((group) => group.panel.name)).toEqual(['Blood count (CBC)', 'Thyroid']);
  expect(panels[0].columns.map((column) => column.date)).toEqual(['2023-01-05', '2024-03-12']);
});

test('notices when the reference range changed between results', () => {
  expect(rangeChanged(reading({ refLow: 45, refHigh: null }), reading({ refLow: 39, refHigh: null }))).toBe(true);
  expect(rangeChanged(reading({}), reading({}))).toBe(false);
  expect(rangeChanged(reading({ refLow: null, refHigh: null }), reading({}))).toBe(false);
});

test('suggests a title from the results only for file-name titles', () => {
  const report = { title: 'physicalexam CBC Nov18,2024', reportDate: '2024-11-18',
    document: { filename: 'physicalexam_CBC_Nov18,2024.pdf' } };
  expect(isFileNameTitle(report)).toBe(true);
  expect(isFileNameTitle({ ...report, title: 'My own title' })).toBe(false);
  expect(suggestTitle(report, [reading({}), reading({ testKey: 'wbc', testName: 'WBC', unit: 'K/uL' })]))
    .toBe('Blood count (CBC) · Nov 18, 2024');
  expect(suggestTitle(report, [reading({ testKey: 'vitamin d 25-hydroxy', testName: 'Vitamin D 25-Hydroxy', unit: 'ng/mL' })]))
    .toBe('Vitamin D 25-Hydroxy · Nov 18, 2024');
});

test('a multi-date export is compared from its own date, not its oldest column', () => {
  const chol = (fields) => reading({ testKey: 'cholesterol', testName: 'Cholesterol', unit: 'mg/dL', refLow: 0, refHigh: 199, reportId: 6, ...fields });
  const own = [
    chol({ id: 61, value: '207', valueNum: 207, date: '2024-11-18' }),
    chol({ id: 62, value: '208', valueNum: 208, date: '2025-10-06' }),
    chol({ id: 63, value: '229', valueNum: 229, date: '2026-11-04' }),
  ];
  const { rows, columns } = reportTrends(own, [], 6, '2026-11-04');
  expect(rows[0].reading.value).toBe('229');
  expect(formatDelta(rows[0].comparison, 'mg/dL')).toBe('+21 mg/dL');
  expect(columns.map((column) => column.isThisReport)).toEqual([false, false, true]);
});

test('older lab names and mEq/L results line up with newer reports', () => {
  expect(comparisonKey('CALC LDL CHOL')).toBe(comparisonKey('LDL Chol Calc (NIH)'));
  expect(comparisonKey('RISK RATIO LDL/HDL')).toBe(comparisonKey('LDL/HDL Ratio'));
  expect(comparisonKey('LYMPHOCYTES')).toBe(comparisonKey('Lymphs'));
  expect(comparisonKey('Lymphs (Absolute)')).not.toBe(comparisonKey('Lymphs'));
  const series = groupReadings([
    reading({ testKey: 'sodium', testName: 'SODIUM', unit: 'MEQ/L', value: '140', valueNum: 140, date: '2017-04-28' }),
    reading({ testKey: 'sodium', testName: 'Sodium', unit: 'mmol/L', value: '138', valueNum: 138, date: '2023-10-09' }),
    reading({ testKey: 'calcium', testName: 'CALCIUM', unit: 'MEQ/L', value: '4.7', valueNum: 4.7, date: '2017-04-28' }),
    reading({ testKey: 'calcium', testName: 'Calcium', unit: 'mmol/L', value: '2.3', valueNum: 2.3, date: '2023-10-09' }),
  ]);
  const sodium = series.find((item) => item.testName === 'Sodium');
  expect(sodium.readings).toHaveLength(2);
  expect(formatDelta(sodium.comparison, 'mmol/L')).toBe('−2 mmol/L');
  // Calcium carries two charges: mEq/L and mmol/L are different numbers.
  expect(series.filter((item) => /calcium/i.test(item.testName))).toHaveLength(2);
});

test('places a result within its own normal range', () => {
  expect(rangePosition(reading({ valueNum: 15, refLow: 13, refHigh: 17 }))).toBe(0.5);
  expect(rangePosition(reading({ valueNum: 229, refLow: null, refHigh: 199 }))).toBeCloseTo(1.15, 2);
  expect(rangePosition(reading({ valueNum: 41, refLow: 39, refHigh: null }))).toBeNull();
  expect(rangePosition(reading({ valueNum: null, value: '<0.2' }))).toBeNull();
});

test('time windows count back from the latest result', () => {
  const series = groupReadings(['2017-04-28', '2023-10-09', '2024-11-18', '2026-11-04'].map((date, index) =>
    reading({ value: String(10 + index), valueNum: 10 + index, date })));
  const { points } = trendPointsFor(series[0]);
  expect(pointsInWindow(points, 'all')).toHaveLength(4);
  expect(pointsInWindow(points, 3).map((point) => point.date)).toEqual(['2024-11-18', '2026-11-04']);
  expect(pointsInWindow(points, 5).map((point) => point.date)).toEqual(['2023-10-09', '2024-11-18', '2026-11-04']);
  expect(pointsInWindow(points, 1).map((point) => point.date)).toEqual(['2026-11-04']);
});

test('health map summarises each panel and picks an out-of-range test to draw', () => {
  const lipid = (key, name, values, refHigh) => values.map(([date, value]) =>
    reading({ testKey: key, testName: name, unit: 'mg/dL', value: String(value), valueNum: value, refLow: null, refHigh, date }));
  const series = groupReadings([
    ...lipid('cholesterol', 'Cholesterol', [['2023-10-09', 151], ['2026-11-04', 229]], 199),
    ...lipid('triglycerides', 'Triglycerides', [['2023-10-09', 86], ['2026-11-04', 122]], 149),
    reading({ testKey: 'tsh', testName: 'TSH', unit: 'uIU/mL', value: '2.1', valueNum: 2.1, refLow: 0.45, refHigh: 4.5, date: '2024-11-18' }),
  ]);
  const [lipids, thyroid] = panelSummaries(series);
  expect(lipids).toMatchObject({ testCount: 2, high: 1, low: 0, lastDate: '2026-11-04' });
  expect(lipids.headline.testName).toBe('Cholesterol');
  expect(thyroid).toMatchObject({ testCount: 1, high: 0, low: 0, headline: null });
});

test('compare lines place every result as a percentage of its range', () => {
  const series = groupReadings([
    reading({ testKey: 'ldl', testName: 'LDL', unit: 'mg/dL', value: '150', valueNum: 150, refLow: null, refHigh: 100, date: '2024-11-18' }),
    reading({ testKey: 'ldl', testName: 'LDL', unit: 'mg/dL', value: '89', valueNum: 89, refLow: 0, refHigh: 99, date: '2023-10-09' }),
    reading({ testKey: 'hdl', testName: 'HDL', unit: 'mg/dL', value: '42', valueNum: 42, refLow: 39, refHigh: null, date: '2023-10-09' }),
  ]);
  const [hdl, ldl] = compareLines(series);
  expect(ldl.points.map((point) => Math.round(point.percent))).toEqual([90, 150]);
  expect(hdl.points).toHaveLength(0);
});
