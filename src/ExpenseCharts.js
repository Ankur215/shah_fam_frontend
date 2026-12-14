// Earnings, savings and expenses by month: grouped columns on one axis, with a legend, a
// tooltip on hover or keyboard focus, and a table view (from ChartFrame).
import { useEffect, useRef, useState } from 'react';
import { ChartFrame } from './Charts';
import './TravelExperiences.css';
import { SERIES_COLORS, monthLabel } from './expensesApi';

const LAYOUT = { height: 220, left: 52, right: 8, top: 12, bottom: 28 };
const SERIES = [['income', 'Earnings'], ['saving', 'Savings'], ['expense', 'Expenses']];
const leftOver = (row) => Number(row.income) - Number(row.expense) - Number(row.saving || 0);
const describe = (row, formatValue) => SERIES.map(([key, label]) => `${label.toLowerCase()} ${formatValue(row[key] || 0)}`).join(', ');

function useWidth(fallback = 560) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function niceMax(value) {
  if (value <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / step) * step;
}

const compact = (value) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);

export function IncomeExpenseChart({ data, formatValue }) {
  const [active, setActive] = useState(null);
  const [plotRef, width] = useWidth();
  const max = niceMax(Math.max(0, ...data.flatMap((row) => SERIES.map(([key]) => Number(row[key] || 0)))));
  const plotWidth = width - LAYOUT.left - LAYOUT.right;
  const plotHeight = LAYOUT.height - LAYOUT.top - LAYOUT.bottom;
  const slot = plotWidth / Math.max(1, data.length);
  const bar = Math.max(3, Math.min(14, (slot - 10) / SERIES.length));
  const y = (value) => LAYOUT.top + plotHeight - (value / max) * plotHeight;
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(plotWidth / 40))));
  const table = <table className="data-table"><thead><tr><th scope="col">Month</th>
    {SERIES.map(([key, label]) => <th key={key} scope="col">{label}</th>)}<th scope="col">Left over</th></tr></thead>
    <tbody>{data.map((row) => <tr key={row.month}><th scope="row">{monthLabel(row.month)}</th>
      {SERIES.map(([key]) => <td key={key}>{formatValue(row[key] || 0)}</td>)}
      <td>{formatValue(leftOver(row))}</td></tr>)}</tbody></table>;

  return <ChartFrame title="Earnings, savings and expenses" description="The 12 months up to the selected period." table={table}>
    <ul className="exp-legend" aria-label="Legend">
      {SERIES.map(([key, label]) => <li key={key}><i style={{ background: SERIES_COLORS[key] }} />{label}</li>)}
    </ul>
    <div className="chart-plot" ref={plotRef}>
      <svg viewBox={`0 0 ${width} ${LAYOUT.height}`} role="img" onMouseLeave={() => setActive(null)}
        aria-label={`Earnings, savings and expenses by month: ${data.map((row) => `${monthLabel(row.month)} ${describe(row, formatValue)}`).join('; ')}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((share) => <g key={share}>
          <line className="chart-grid" x1={LAYOUT.left} x2={width - LAYOUT.right} y1={y(max * share)} y2={y(max * share)} />
          <text className="chart-axis" x={LAYOUT.left - 6} y={y(max * share) + 3} textAnchor="end">{compact(max * share)}</text>
        </g>)}
        {data.map((row, index) => {
          const start = LAYOUT.left + slot * index + (slot - bar * SERIES.length - 2 * (SERIES.length - 1)) / 2;
          return <g key={row.month}>
            <rect x={LAYOUT.left + slot * index} y={LAYOUT.top} width={slot} height={plotHeight} fill="transparent"
              tabIndex={0} aria-label={`${monthLabel(row.month)}: ${describe(row, formatValue)}`}
              onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} />
            {SERIES.map(([key], seriesIndex) => {
              const value = Number(row[key] || 0);
              if (!(value > 0)) return null;
              const top = y(value);
              const height = LAYOUT.top + plotHeight - top;
              const x = start + seriesIndex * (bar + 2);
              const radius = Math.min(4, bar / 2, height);
              return <path key={key} pointerEvents="none" fill={SERIES_COLORS[key]} opacity={active === null || active === index ? 1 : 0.55}
                d={`M${x},${top + height} V${top + radius} Q${x},${top} ${x + radius},${top} H${x + bar - radius}
                  Q${x + bar},${top} ${x + bar},${top + radius} V${top + height} Z`} />;
            })}
            {index % labelEvery === 0 && <text className="chart-axis" x={LAYOUT.left + slot * index + slot / 2} y={LAYOUT.height - 9}
              textAnchor="middle">{monthLabel(row.month, 'short')}</text>}
          </g>;
        })}
        <line className="chart-baseline" x1={LAYOUT.left} x2={width - LAYOUT.right} y1={y(0)} y2={y(0)} />
      </svg>
      {active !== null && <div className="chart-tooltip" role="status"
        style={{ left: `${((LAYOUT.left + slot * active + slot / 2) / width) * 100}%` }}>
        <strong>{monthLabel(data[active].month)}</strong>
        {SERIES.map(([key, label]) => <span key={key}>{label} {formatValue(data[active][key] || 0)}</span>)}
        <span>Left over {formatValue(leftOver(data[active]))}</span>
      </div>}
    </div>
  </ChartFrame>;
}
