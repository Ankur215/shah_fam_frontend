// Pure helpers for the Medical reports section: grouping readings into tests,
// deciding when two results can be compared, trend points, report comparison
// and search. Nothing here judges a result as good or bad: changes are shown
// as plain differences, and only between results that are directly comparable.
import { formatDate } from './dates';

export const REPORT_STATUSES = {
  uploading: { label: 'Uploading', tone: 'info' },
  uploaded: { label: 'Uploaded', tone: 'info' },
  processing: { label: 'Processing', tone: 'info' },
  review_required: { label: 'Review required', tone: 'warn' },
  ready: { label: 'Ready', tone: 'ok' },
  failed: { label: 'Processing failed', tone: 'error' },
};

export const CATEGORY_ICONS = {
  'Blood Tests': '🩸',
  Imaging: '🩻',
  Prescriptions: '℞',
  'Doctor Visits': '🩺',
  Vaccinations: '💉',
  'Medical Procedures': '⚕',
  'Other Reports': '📄',
};

export function categoryIcon(category) {
  return CATEGORY_ICONS[category] || '📄';
}

export function formatReadingDate(value) {
  return value ? formatDate(value) : 'Date not recorded';
}

// Units are compared ignoring case, spacing and the two ways of writing micro
// (µ/μ/u). Nothing is converted: "g/dL" and "g/L" stay separate.
export function unitKey(unit) {
  return (unit || '').trim().toLowerCase().replace(/\s+/g, '').replace(/[µμ]/g, 'u')
    // eGFR: "mL/min/1.73" is a shortened "mL/min/1.73m2" (per 1.73 m² of body surface).
    .replace(/\/1\.73(?:m2|m²|sqm)?$/, '/1.73m2');
}

export function readingValue(reading) {
  return reading.unit ? `${reading.value} ${reading.unit}` : reading.value;
}

function byDateDesc(first, second) {
  // Readings without a date go last: they cannot be placed in time.
  if (first.date && !second.date) return -1;
  if (!first.date && second.date) return 1;
  return (second.date || '').localeCompare(first.date || '')
    || (second.createdAt || '').localeCompare(first.createdAt || '')
    || second.id - first.id;
}

// Difference between two results, or null with a reason when they should not
// be compared. Derived values are labelled as calculated in the interface.
export function compareValues(latest, previous) {
  if (!latest || !previous) return { delta: null, reason: null };
  if (readingUnitKey(latest) !== readingUnitKey(previous)) {
    return { delta: null, reason: 'Different units — not compared' };
  }
  if (typeof latest.valueNum !== 'number' || typeof previous.valueNum !== 'number') {
    return { delta: null, reason: 'Not a plain number — not compared' };
  }
  const delta = latest.valueNum - previous.valueNum;
  const decimals = Math.max(decimalPlaces(latest.value), decimalPlaces(previous.value));
  return { delta: Number(delta.toFixed(decimals)), reason: null, decimals };
}

function decimalPlaces(text) {
  const match = String(text || '').replace(/,/g, '').match(/\.(\d+)$/);
  return match ? Math.min(match[1].length, 4) : 0;
}

export function formatDelta({ delta, decimals = 0 }, unit) {
  if (delta === null || delta === undefined) return '';
  if (delta === 0) return `No change${unit ? ` (${unit})` : ''}`;
  const sign = delta > 0 ? '+' : '−';
  return `${sign}${Math.abs(delta).toFixed(decimals)}${unit ? ` ${unit}` : ''}`;
}

// Lab reports name the same test in different ways ("LDL, Calculation",
// "LDL Cholesterol", "LDL-C"). Names in one group below are treated as the
// same test so their results line up over time. Only well-known synonyms are
// listed; any other name is matched on its own spelling. Results are still
// split by unit, so nothing is compared across units.
const TEST_SYNONYMS = {
  cholesterol: ['cholesterol', 'total cholesterol', 'cholesterol total', 'chol', 'tc'],
  // Each group is one test under the names different labs print for it.
  triglycerides: ['triglycerides', 'triglyceride', 'tg', 'trigs'],
  hdl: ['hdl', 'hdl cholesterol', 'hdl c', 'cholesterol hdl', 'hdl direct', 'hdl cholesterol direct'],
  ldl: ['ldl', 'ldl cholesterol', 'ldl c', 'ldl calculation', 'ldl calculated', 'ldl calc', 'calculated ldl',
    'ldl cholesterol calculated', 'cholesterol ldl', 'ldl cholesterol calc', 'ldl chol calc', 'ldl chol calc nih',
    'ldl cholesterol calc nih', 'calc ldl chol', 'calc ldl cholesterol', 'calculated ldl cholesterol'],
  vldl: ['vldl', 'vldl cholesterol', 'vldl c', 'vldl calculated', 'vldl cholesterol cal', 'vldl cholesterol calc'],
  'non-hdl': ['non hdl', 'non hdl cholesterol', 'non hdl c'],
  'chol-hdl-ratio': ['cholesterol hdl ratio', 'total cholesterol hdl ratio', 'chol hdl ratio', 'tc hdl ratio',
    'cholesterol hdl', 'total cholesterol hdl cholesterol ratio'],
  'ldl-hdl-ratio': ['ldl hdl ratio', 'risk ratio ldl hdl', 'ldl hdl risk ratio', 'ldl c hdl c ratio', 'ldl cholesterol hdl cholesterol ratio'],
  hba1c: ['hba1c', 'hb a1c', 'a1c', 'hemoglobin a1c', 'haemoglobin a1c', 'glycated hemoglobin',
    'glycated haemoglobin', 'glycosylated hemoglobin', 'glycosylated haemoglobin', 'hemoglobin a1c percent',
    'haemoglobin a1c percent'],
  hemoglobin: ['hemoglobin', 'haemoglobin', 'hb', 'hgb'],
  'glucose-fasting': ['glucose fasting', 'fasting glucose', 'fasting blood sugar', 'fbs', 'fasting plasma glucose',
    'blood sugar fasting', 'glucose fasting plasma', 'plasma glucose fasting'],
  tsh: ['tsh', 'thyroid stimulating hormone'],
  'vitamin-d': ['vitamin d', 'vitamin d 25 hydroxy', '25 hydroxy vitamin d', '25 oh vitamin d', 'vitamin d 25 oh',
    'vitamin d total', '25 oh d'],
  'vitamin-b12': ['vitamin b12', 'vitamin b 12', 'b12', 'cobalamin'],
  creatinine: ['creatinine'],
  co2: ['co2', 'carbon dioxide', 'carbon dioxide total', 'total co2', 'bicarbonate', 'hco3'],
  calcium: ['calcium', 'calcium total', 'total calcium'],
  'total-protein': ['protein total', 'total protein'],
  'total-bilirubin': ['bilirubin total', 'total bilirubin'],
  'ag-ratio': ['a g ratio', 'albumin globulin ratio', 'albumin to globulin ratio'],
  'bun-creatinine-ratio': ['bun creatinine ratio', 'bun to creatinine ratio', 'urea creatinine ratio'],
  'free-t4': ['t4 free', 'free t4', 'ft4', 'free thyroxine', 'thyroxine free'],
  mcv: ['mcv', 'mean cell volume', 'mean corpuscular volume'],
  mch: ['mch', 'mean cell hemoglobin', 'mean corpuscular hemoglobin', 'mean cell haemoglobin'],
  mchc: ['mchc', 'mean cell hemoglobin concentration', 'mean corpuscular hemoglobin concentration',
    'mean cell haemoglobin concentration'],
  mpv: ['mpv', 'mean platelet volume'],
  // White cell differential as a percentage; "(Absolute)" counts keep their own names.
  neutrophils: ['neutrophils', 'neutrophil', 'neutrophils percent', 'neut'],
  lymphocytes: ['lymphs', 'lymphocytes', 'lymphocyte', 'lymphocytes percent'],
  monocytes: ['monocytes', 'monocyte', 'monos', 'monocytes percent'],
  eosinophils: ['eos', 'eosinophils', 'eosinophil', 'eosinophils percent'],
  basophils: ['basos', 'basophils', 'basophil', 'basophils percent'],
  'uric-acid': ['uric acid'],
  alt: ['alt', 'sgpt', 'alt sgpt', 'sgpt alt', 'alanine aminotransferase', 'alanine transaminase'],
  ast: ['ast', 'sgot', 'ast sgot', 'sgot ast', 'aspartate aminotransferase', 'aspartate transaminase'],
  platelets: ['platelets', 'platelet count', 'plt'],
  wbc: ['wbc', 'wbc count', 'white blood cells', 'white blood cell count', 'total leucocyte count',
    'total leukocyte count', 'tlc', 'total wbc count'],
  rbc: ['rbc', 'rbc count', 'red blood cells', 'red blood cell count'],
  egfr: ['egfr', 'estimated gfr', 'gfr estimated'],
  bun: ['bun', 'blood urea nitrogen', 'urea nitrogen'],
};

function plainTestName(name) {
  return (name || '').toLowerCase()
    .replace(/[,()[\]/\\._:;-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(serum|s)\s+/, '')
    .replace(/\s+(serum|level)$/, '');
}

const SYNONYM_INDEX = new Map(Object.entries(TEST_SYNONYMS)
  .flatMap(([id, names]) => names.map((name) => [name, `syn:${id}`])));

// The key results are matched on across reports: a known synonym group, or
// the name with punctuation and "serum" removed.
export function comparisonKey(testKeyOrName) {
  const plain = plainTestName(testKeyOrName);
  return SYNONYM_INDEX.get(plain) || plain;
}

// Exports such as "Result Trends" repeat earlier results, so one blood test can
// arrive in several reports. Readings of the same test on the same date with
// the same value and unit are one result: the first is kept, preferring a
// checked reading and one from the report made on that date, and the others
// are attached to it as copies (still shown as sources).
function mergeCopies(readings) {
  const byKey = new Map();
  const undated = [];
  for (const reading of readings) {
    if (!reading.date) { undated.push(reading); continue; }
    const key = `${reading.date}|${String(reading.value).trim().toLowerCase()}|${readingUnitKey(reading)}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(reading);
  }
  const rank = (reading) => [
    reading.isVerified ? 0 : 1,
    reading.reportDate === reading.date ? 0 : 1,
    reading.createdAt || '',
    reading.id,
  ];
  const compareRank = (first, second) => {
    const a = rank(first);
    const b = rank(second);
    for (let index = 0; index < a.length; index += 1) {
      if (a[index] < b[index]) return -1;
      if (a[index] > b[index]) return 1;
    }
    return 0;
  };
  const merged = [...byKey.values()].map((group) => {
    if (group.length === 1) return group[0];
    const [primary, ...copies] = [...group].sort(compareRank);
    return { ...primary, copies };
  });
  return [...merged, ...undated];
}

// For sodium, potassium, chloride and CO2 (ions with a single charge), a
// result in mEq/L is the same number in mmol/L, so the two are one unit.
const SINGLE_CHARGE_IONS = new Set(['sodium', 'potassium', 'chloride', 'syn:co2']);

export function readingUnitKey(reading) {
  const key = unitKey(reading.unit);
  if (key === 'meq/l' && SINGLE_CHARGE_IONS.has(comparisonKey(reading.testKey || reading.testName))) return 'mmol/l';
  return key;
}

// Groups readings into one series per test and unit. A test recorded in two
// different units becomes two series, each noting the other units, so values
// are never compared across units.
export function groupReadings(readings) {
  const byTest = new Map();
  for (const reading of readings) {
    const key = comparisonKey(reading.testKey || reading.testName);
    if (!byTest.has(key)) byTest.set(key, []);
    byTest.get(key).push(reading);
  }
  const series = [];
  for (const [matchKey, items] of byTest) {
    const byUnit = new Map();
    for (const reading of items) {
      const key = readingUnitKey(reading);
      if (!byUnit.has(key)) byUnit.set(key, []);
      byUnit.get(key).push(reading);
    }
    const units = [...byUnit.entries()].map(([key, group]) => ({ key, label: group[0].unit || 'no unit' }));
    for (const [unit, group] of byUnit) {
      const sorted = mergeCopies(group).sort(byDateDesc);
      const [latest, previous] = sorted;
      series.push({
        id: `${matchKey}|${unit}`,
        testKey: latest.testKey,
        // Every stored name in this group, joined so it can be used as one
        // value (for example, sharing a test shares all of its names).
        testKeys: [...new Set(sorted.map((item) => item.testKey))].sort().join('\n'),
        testName: latest.testName,
        otherNames: [...new Set(sorted.map((item) => item.testName))].filter((name) => name !== latest.testName),
        unit: latest.unit || '',
        readings: sorted,
        latest,
        previous: previous || null,
        comparison: compareValues(latest, previous),
        otherUnits: units.filter((other) => other.key !== unit).map((other) => other.label),
        category: latest.section || latest.reportCategory || 'Other',
        providers: [...new Set(sorted.map((reading) => reading.provider).filter(Boolean))],
        hasUnverified: sorted.some((reading) => !reading.isVerified),
        sources: [...new Set(sorted.map((reading) => reading.source))],
      });
    }
  }
  return series.sort((first, second) => first.testName.localeCompare(second.testName)
    || first.unit.localeCompare(second.unit));
}

// Points for a trend chart, oldest first. Only dated plain-number results are
// plotted; the rest are counted so the chart can say what it left out.
export function trendPoints(series) {
  const points = [];
  let skipped = 0;
  for (const reading of [...series.readings].reverse()) {
    if (reading.date && typeof reading.valueNum === 'number') {
      points.push({ reading, date: reading.date, time: Date.parse(`${reading.date}T00:00:00Z`), value: reading.valueNum });
    } else {
      skipped += 1;
    }
  }
  return { points, skipped };
}

// A reference band is drawn only when every plotted result came with the same
// range; ranges differ between laboratories and are not universal limits.
export function sharedReferenceRange(points) {
  if (!points.length) return null;
  const first = points[0].reading;
  if (first.refLow === null && first.refHigh === null) return null;
  const same = points.every(({ reading }) => reading.refLow === first.refLow && reading.refHigh === first.refHigh);
  return same ? { low: first.refLow, high: first.refHigh, text: first.referenceRange } : null;
}

// Rows for comparing two reports: every test in either, with a difference
// only where the two results are comparable.
export function compareReports(firstReadings, secondReadings) {
  const keys = new Map();
  const index = (readings, slot) => {
    for (const reading of readings) {
      const key = `${comparisonKey(reading.testKey || reading.testName)}|${readingUnitKey(reading)}`;
      if (!keys.has(key)) keys.set(key, { key, testName: reading.testName, first: null, second: null });
      const row = keys.get(key);
      if (!row[slot]) row[slot] = reading;
    }
  };
  index(firstReadings, 'first');
  index(secondReadings, 'second');
  return [...keys.values()].map((row) => {
    // Compare the later report's value against the earlier one.
    const comparison = row.first && row.second ? compareValues(row.second, row.first) : { delta: null, reason: null };
    return { ...row, comparison };
  }).sort((first, second) => first.testName.localeCompare(second.testName));
}

export function reportSearchText(report, readings = []) {
  return [
    report.title, report.category, report.provider, report.reportDate,
    report.reportDate && formatDate(report.reportDate), ...(report.tags || []),
    ...readings.map((reading) => reading.testName),
  ].filter(Boolean).join(' ').toLowerCase();
}

export function inDateRange(date, from, to) {
  if (!from && !to) return true;
  if (!date) return false;
  return (!from || date >= from) && (!to || date <= to);
}

export function reportDate(report) {
  return report.reportDate || (report.uploadedAt || '').slice(0, 10) || null;
}

// Timeline entries grouped by year, newest first.
export function timelineGroups(reports) {
  const groups = new Map();
  const sorted = [...reports].sort((first, second) => (reportDate(second) || '').localeCompare(reportDate(first) || ''));
  for (const report of sorted) {
    const date = reportDate(report);
    const year = date ? date.slice(0, 4) : 'Undated';
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year).push(report);
  }
  return [...groups.entries()].map(([year, items]) => ({ year, reports: items }));
}

export function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ACCEPTED_FILE_TYPES = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
export const MAX_FILE_BYTES = 15 * 1024 * 1024;

export function fileProblem(file) {
  if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return 'Only PDF, JPG and PNG files can be added.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > MAX_FILE_BYTES) return 'Files can be up to 15 MB.';
  return null;
}

// High or low against the reference range. A flag printed on the report is
// used as printed; otherwise it is worked out from the range on that same
// report, and marked as calculated.
export function rangeFlag(reading) {
  const printed = (reading.flag || '').trim();
  if (printed) {
    const lower = printed.toLowerCase().replace(/[()]/g, '');
    if (['h', 'hi', 'high', '↑'].includes(lower)) return { label: 'High', tone: 'high', printed: true };
    if (['l', 'lo', 'low', '↓'].includes(lower)) return { label: 'Low', tone: 'low', printed: true };
    return { label: printed, tone: 'other', printed: true };
  }
  if (typeof reading.valueNum !== 'number') return null;
  if (typeof reading.refHigh === 'number' && reading.valueNum > reading.refHigh) return { label: 'High', tone: 'high', printed: false };
  if (typeof reading.refLow === 'number' && reading.valueNum < reading.refLow) return { label: 'Low', tone: 'low', printed: false };
  return null;
}

// Two results' reference ranges differ (both printed, different numbers).
export function rangeChanged(reading, earlier) {
  if (!reading || !earlier) return false;
  const has = (item) => typeof item.refLow === 'number' || typeof item.refHigh === 'number';
  return has(reading) && has(earlier) && (reading.refLow !== earlier.refLow || reading.refHigh !== earlier.refHigh);
}

function datedColumns(rows, isThisReport = () => false) {
  const dates = [...new Set(rows.flatMap((row) => [...row.cells.keys()]))]
    .sort((first, second) => (first || '￿').localeCompare(second || '￿'));
  return dates.map((date) => ({ date, isThisReport: isThisReport(date) }));
}

function seriesCells(series, pick = (item) => item) {
  const cells = new Map();
  for (const merged of series.readings) {
    const item = pick(merged);
    const date = item.date || '';
    if (!cells.has(date)) cells.set(date, item);
  }
  return cells;
}

// "Result trends" for one report: a row for each test in the report and a
// column for every date that test was done for this person, oldest first —
// the report's own results beside every earlier and later one. The report's
// own date is highlighted, and each row's change is measured from the result
// before that date.
export function reportTrends(reportReadings, personReadings, reportId, reportDate = null) {
  const all = [
    ...personReadings.filter((item) => item.reportId !== reportId),
    ...reportReadings.map((item) => ({ ...item, reportId })),
  ];
  const groups = new Map(groupReadings(all).map((series) => [series.id, series]));
  const ownBySeries = new Map();
  for (const reading of reportReadings) {
    const id = `${comparisonKey(reading.testKey || reading.testName)}|${readingUnitKey(reading)}`;
    if (!groups.has(id)) continue;
    if (!ownBySeries.has(id)) ownBySeries.set(id, []);
    ownBySeries.get(id).push(reading);
  }
  const rows = [];
  for (const [id, own] of ownBySeries) {
    const series = groups.get(id);
    // A result repeated in several reports is shown as this report's copy.
    const cells = seriesCells(series, (merged) =>
      [merged, ...(merged.copies || [])].find((copy) => copy.reportId === reportId) || merged);
    // The report's own result: the one on the report date, else its latest.
    const mine = own.find((item) => reportDate && item.date === reportDate)
      || [...own].sort((first, second) => (second.date || '').localeCompare(first.date || ''))[0];
    const current = cells.get(mine.date || '') || mine;
    const previous = series.readings.find((item) => item.date && current.date && item.date < current.date) || null;
    rows.push({ id, series, reading: current, cells, previous, comparison: compareValues(current, previous) });
  }
  const ownDates = new Set(reportReadings.map((item) => item.date).filter(Boolean));
  const columns = datedColumns(rows, (date) => (reportDate && ownDates.has(reportDate)
    ? date === reportDate
    : rows.some((row) => row.cells.get(date)?.reportId === reportId)));
  const pastCount = rows.reduce((total, row) => total + row.series.readings.length - 1, 0);
  return { rows, columns, pastCount };
}

// Tests grouped the way labs order them, for the panel view.
export const PANELS = [
  { id: 'lipid', name: 'Lipid panel', keys: ['cholesterol', 'triglycerides', 'hdl', 'ldl', 'vldl', 'non-hdl', 'chol-hdl-ratio', 'ldl-hdl-ratio'] },
  { id: 'diabetes', name: 'Blood sugar', keys: ['hba1c', 'glucose-fasting'], pattern: /\bglucose\b|\binsulin\b/ },
  { id: 'cbc', name: 'Blood count (CBC)', keys: ['wbc', 'rbc', 'hemoglobin', 'platelets', 'mcv', 'mch', 'mchc', 'mpv'],
    pattern: /hematocrit|haematocrit|\bhct\b|\brdw\b|neutrophil|lymph|monocyte|\beos|baso|granulocyte|reticulocyte/ },
  { id: 'metabolic', name: 'Kidney, liver & electrolytes',
    keys: ['creatinine', 'egfr', 'bun', 'co2', 'calcium', 'total-protein', 'total-bilirubin', 'ag-ratio', 'bun-creatinine-ratio', 'alt', 'ast', 'uric-acid'],
    pattern: /sodium|potassium|chloride|albumin|globulin|alkaline phosphatase|anion gap|osmolality|bilirubin|\bggt\b|urea/ },
  { id: 'thyroid', name: 'Thyroid', keys: ['tsh', 'free-t4'], pattern: /\bt3\b|\bt4\b|thyro/ },
  { id: 'vitamins', name: 'Vitamins & minerals', keys: ['vitamin-d', 'vitamin-b12'],
    pattern: /ferritin|\biron\b|folate|vitamin|magnesium|zinc|tibc|transferrin/ },
];
const OTHER_PANEL = { id: 'other', name: 'Other tests' };

export function testPanel(testKeyOrName) {
  const key = comparisonKey(testKeyOrName);
  const plain = plainTestName(testKeyOrName);
  return PANELS.find((panel) => panel.keys.some((id) => key === `syn:${id}`))
    || PANELS.find((panel) => panel.pattern?.test(plain))
    || OTHER_PANEL;
}

// The panel view: each panel's tests as rows, every date as a column.
export function panelTrends(seriesList) {
  const byPanel = new Map();
  for (const series of seriesList) {
    const panel = testPanel(series.testKey || series.testName);
    if (!byPanel.has(panel.id)) byPanel.set(panel.id, { panel, rows: [] });
    byPanel.get(panel.id).rows.push({
      id: series.id, series, reading: series.latest, cells: seriesCells(series),
      previous: series.previous, comparison: series.comparison,
    });
  }
  return [...PANELS, OTHER_PANEL].filter((panel) => byPanel.has(panel.id)).map((panel) => {
    const { rows } = byPanel.get(panel.id);
    return { panel, rows, columns: datedColumns(rows) };
  });
}

// Uploads are titled from their file name ("physicalexam CBC Nov18,2024").
// A title still equal to that can be replaced by one from the contents.
export function isFileNameTitle(report) {
  const filename = report.document?.filename;
  if (!filename) return false;
  const stem = filename.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').trim();
  return report.title === stem;
}

export function suggestTitle(report, readings) {
  if (!readings.length) return null;
  const series = groupReadings(readings);
  const panels = [...new Set(series.map((item) => testPanel(item.testKey || item.testName).name))];
  const known = panels.filter((name) => name !== OTHER_PANEL.name);
  let name;
  if (series.length === 1) name = series[0].testName;
  else if (known.length === 1 && panels.length === 1) name = known[0];
  else if (known.length && known.length <= 3) name = `${known.join(', ')}${panels.length > known.length ? ' & more' : ''}`;
  else name = 'Lab results';
  const date = report.reportDate ? ` · ${formatDate(report.reportDate)}` : '';
  return `${name}${date}`.slice(0, 255);
}

// Notes that belong on one test's chart: notes for every test, and notes
// for this test under any of its names.
export function eventsForSeries(events, series) {
  const key = comparisonKey(series.testKey || series.testName);
  return events.filter((event) => !event.testKey || comparisonKey(event.testKey) === key);
}

function monthsBetween(fromDate, toDate) {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
}

export function formatAge(months) {
  if (months < 1) return 'this month';
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(months / 12);
  return `${years} year${years === 1 ? '' : 's'}${months % 12 >= 6 ? ' and a half' : ''} ago`;
}

// Results worth a look on the overview, from the readings alone:
// - the latest result is outside the range printed on its report, with how
//   long ago it was tested (a retest is suggested after a year);
// - the last three or more dated results all moved the same way.
// Only facts are stated (outside the printed range, rising, falling); nothing
// says whether a change is good or bad.
export function healthInsights(series, today) {
  const insights = [];
  for (const item of series) {
    const latest = item.latest;
    if (!latest?.date) continue;
    const flag = rangeFlag(latest);
    const months = monthsBetween(latest.date, today);
    const { points } = trendPoints(item);
    let run = 1;
    let direction = 0;
    for (let index = points.length - 1; index > 0; index -= 1) {
      const step = Math.sign(points[index].value - points[index - 1].value);
      if (step === 0 || (direction && step !== direction)) break;
      direction = step;
      run += 1;
    }
    const trend = run >= 3 && points[points.length - 1].reading.id === latest.id ? {
      direction: direction > 0 ? 'rising' : 'falling',
      count: run,
      from: points[points.length - run],
      comparison: compareValues(latest, points[points.length - run].reading),
    } : null;
    const outOfRange = flag && (flag.tone === 'high' || flag.tone === 'low') ? flag : null;
    if (!outOfRange && !trend) continue;
    insights.push({
      id: item.id, series: item, latest, flag: outOfRange, trend, months,
      retestDue: Boolean(outOfRange) && months >= 12,
    });
  }
  // Out-of-range results first (longest since tested first), then trends.
  return insights.sort((first, second) => (Boolean(second.flag) - Boolean(first.flag))
    || (second.months - first.months)
    || first.series.testName.localeCompare(second.series.testName));
}

// Where a result sits in its own report's normal range: 0 at the bottom of
// the range, 1 at the top (below 0 or above 1 when outside). A range with
// only an upper limit ("<200") starts at 0; one with only a lower limit
// (">39") has no top, so it cannot be placed.
export function rangePosition(reading) {
  if (typeof reading.valueNum !== 'number' || typeof reading.refHigh !== 'number') return null;
  const low = typeof reading.refLow === 'number' ? reading.refLow : 0;
  if (reading.refHigh <= low) return null;
  return (reading.valueNum - low) / (reading.refHigh - low);
}

// Dated, plotted points of a series inside a time window measured back from
// its latest result ('all', or a number of years).
export function pointsInWindow(points, years) {
  if (years === 'all' || !points.length) return points;
  const last = points[points.length - 1].time;
  const from = last - years * 365.25 * 24 * 3600 * 1000;
  return points.filter((point) => point.time >= from);
}

// One tile per panel for the overview's health map: how many tests, how
// many latest results are outside their printed range, when it was last
// tested, and the series to draw as its sparkline.
export function panelSummaries(seriesList) {
  return panelTrends(seriesList).map(({ panel, rows }) => {
    const series = rows.map((row) => row.series);
    const flags = series.map((item) => rangeFlag(item.latest)).filter((flag) => flag && flag.tone !== 'other');
    const lastDate = series.map((item) => item.latest.date).filter(Boolean).sort().pop() || null;
    const plotted = series.map((item) => ({ item, count: trendPoints(item).points.length })).filter((entry) => entry.count >= 2);
    const order = (item) => {
      const index = (panel.keys || []).findIndex((id) => comparisonKey(item.testKey || item.testName) === `syn:${id}`);
      return index === -1 ? 99 : index;
    };
    // The sparkline shows a test whose latest result is outside its range,
    // else the panel's lead test (cholesterol for lipids), else the one with
    // the most results.
    const outside = (item) => (['high', 'low'].includes(rangeFlag(item.latest)?.tone) ? 0 : 1);
    const headline = plotted.sort((first, second) => outside(first.item) - outside(second.item)
      || order(first.item) - order(second.item) || second.count - first.count)[0]?.item || null;
    // With nothing to draw, the tile names one result instead (an
    // out-of-range one first).
    const single = headline ? null
      : series.find((item) => ['high', 'low'].includes(rangeFlag(item.latest)?.tone)) || series[0] || null;
    return {
      panel, series, testCount: series.length, lastDate, headline, single,
      high: flags.filter((flag) => flag.tone === 'high').length,
      low: flags.filter((flag) => flag.tone === 'low').length,
    };
  });
}

// Lines for the compare chart: each result as a percentage of its own
// report's normal range (0% = bottom, 100% = top), so tests in different
// units share one axis. Ranges with no top (">39") cannot be placed.
export function compareLines(seriesList) {
  return seriesList.map((series) => {
    const points = trendPoints(series).points
      .map((point) => ({ ...point, position: rangePosition(point.reading) }))
      .filter((point) => point.position !== null)
      .map((point) => ({ ...point, percent: point.position * 100 }));
    return { series, points };
  });
}
