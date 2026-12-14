// Small charts shared by Travel analytics and the FinTrack dashboard. Each shows one measure in the family's
// theme color (one series, so no legend), answers hover and keyboard focus
// with a tooltip, and can be switched to a table.
import { useEffect, useId, useRef, useState } from 'react';
import './Charts.css';

const LAYOUT = { height: 210, left: 34, right: 10, top: 14, bottom: 30 };

// The chart is drawn at the width it is shown at, so its text stays a
// readable size instead of shrinking with the drawing.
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
  if (value <= 4) return Math.max(1, value);
  const step = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / step) * step;
}

function ticks(max) {
  const count = Math.min(4, max);
  return Array.from({ length: count + 1 }, (_, index) => Math.round((max / count) * index));
}

export function ChartFrame({ title, description, table, children }) {
  const [asTable, setAsTable] = useState(false);
  const headingId = useId();
  return <figure className="chart" aria-labelledby={headingId}>
    <figcaption className="chart-head">
      <span id={headingId} className="chart-title">{title}</span>
      <button type="button" className="link-button" aria-pressed={asTable} onClick={() => setAsTable((value) => !value)}>
        {asTable ? 'Show chart' : 'Show table'}</button>
    </figcaption>
    {description && <p className="chart-description">{description}</p>}
    {asTable ? table : children}
  </figure>;
}

// Vertical bars for a measure over an ordered dimension (years, months).
export function ColumnChart({ title, description, data, valueLabel, formatValue = String }) {
  const [active, setActive] = useState(null);
  const [plotRef, width] = useWidth();
  const CHART = { ...LAYOUT, width };
  const max = niceMax(Math.max(0, ...data.map((item) => item.value)));
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const slot = plotWidth / Math.max(1, data.length);
  const barWidth = Math.max(4, Math.min(36, slot - 2));
  const y = (value) => CHART.top + plotHeight - (value / max) * plotHeight;
  // Leave about 34px per label so names never collide.
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(plotWidth / 34))));
  const table = <table className="data-table"><thead><tr><th scope="col">{title}</th><th scope="col">{valueLabel}</th></tr></thead>
    <tbody>{data.map((item) => <tr key={item.label}><th scope="row">{item.label}</th><td>{formatValue(item.value)}</td></tr>)}</tbody></table>;

  return <ChartFrame title={title} description={description} table={table}>
    <div className="chart-plot" ref={plotRef}>
      <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img"
        aria-label={`${title}: ${data.map((item) => `${item.label} ${formatValue(item.value)}`).join(', ')}`}
        onMouseLeave={() => setActive(null)}>
        {ticks(max).map((tick) => <g key={tick}>
          <line className="chart-grid" x1={CHART.left} x2={CHART.width - CHART.right} y1={y(tick)} y2={y(tick)} />
          <text className="chart-axis" x={CHART.left - 6} y={y(tick) + 3} textAnchor="end">{tick}</text>
        </g>)}
        {data.map((item, index) => {
          const x = CHART.left + slot * index + (slot - barWidth) / 2;
          const top = y(item.value);
          const height = CHART.top + plotHeight - top;
          const radius = Math.min(4, barWidth / 2, height);
          return <g key={item.label}>
            {/* Hit target: the whole column, taller and wider than the bar. */}
            <rect x={CHART.left + slot * index} y={CHART.top} width={slot} height={plotHeight} fill="transparent"
              tabIndex={0} aria-label={`${item.label}: ${formatValue(item.value)} ${valueLabel}`}
              onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} />
            {item.value > 0 && <path className={`chart-bar-mark${active === index ? ' chart-bar-active' : ''}`} pointerEvents="none"
              d={`M${x},${top + height} V${top + radius} Q${x},${top} ${x + radius},${top} H${x + barWidth - radius}
                Q${x + barWidth},${top} ${x + barWidth},${top + radius} V${top + height} Z`} />}
            {index % labelEvery === 0 && <text className="chart-axis" x={x + barWidth / 2} y={CHART.height - 10} textAnchor="middle">{item.short || item.label}</text>}
          </g>;
        })}
        <line className="chart-baseline" x1={CHART.left} x2={CHART.width - CHART.right} y1={y(0)} y2={y(0)} />
      </svg>
      {active !== null && <div className="chart-tooltip" role="status"
        style={{ left: `${((CHART.left + slot * active + slot / 2) / CHART.width) * 100}%` }}>
        <strong>{data[active].label}</strong>
        <span>{formatValue(data[active].value)} {valueLabel}</span>
        {data[active].detail && <span>{data[active].detail}</span>}
      </div>}
    </div>
  </ChartFrame>;
}

// Ranked horizontal bars (HTML) for categories: cuisines, cities, countries.
export function RankBars({ title, description, items, valueLabel, formatValue = String, limit = 8, onSelect }) {
  const shown = items.slice(0, limit);
  const max = Math.max(1, ...shown.map((item) => item.value));
  const table = <table className="data-table"><thead><tr><th scope="col">Name</th><th scope="col">{valueLabel}</th></tr></thead>
    <tbody>{items.map((item) => <tr key={item.label}><th scope="row">{item.label}</th><td>{formatValue(item.value)}{item.detail ? ` · ${item.detail}` : ''}</td></tr>)}</tbody></table>;
  return <ChartFrame title={title} description={description} table={table}>
    <ol className="chart-rank">
      {shown.map((item) => {
        const content = <>
          <span className="chart-rank-label">{item.label}</span>
          <span className="chart-rank-bar" aria-hidden="true"><span style={{ width: `${(item.value / max) * 100}%` }} /></span>
          <span className="chart-rank-value">{formatValue(item.value)}</span>
          {item.detail && <span className="chart-rank-detail">{item.detail}</span>}
        </>;
        return <li key={item.label} title={`${item.label}: ${formatValue(item.value)} ${valueLabel}${item.detail ? ` · ${item.detail}` : ''}`}>
          {onSelect ? <button type="button" className="chart-rank-row" onClick={() => onSelect(item)}>{content}</button>
            : <div className="chart-rank-row">{content}</div>}
        </li>;
      })}
    </ol>
    {items.length > limit && <p className="chart-description">+ {items.length - limit} more in the table view.</p>}
  </ChartFrame>;
}

// Two parts of a whole, e.g. domestic vs international trips, labeled directly.
export function SplitBar({ title, parts }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  if (!total) return null;
  return <div className="chart-split" role="img" aria-label={`${title}: ${parts.map((part) => `${part.label} ${part.value}`).join(', ')}`}>
    <div className="chart-split-bar" aria-hidden="true">
      {parts.filter((part) => part.value).map((part, index) => <span key={part.label}
        className={`chart-split-part chart-split-${index}`} style={{ flexGrow: part.value }} />)}
    </div>
    <div className="chart-split-labels" aria-hidden="true">
      {parts.map((part, index) => <span key={part.label}><i className={`chart-split-key chart-split-${index}`} />
        {part.label} <strong>{part.value}</strong> ({Math.round((part.value / total) * 100)}%)</span>)}
    </div>
  </div>;
}
