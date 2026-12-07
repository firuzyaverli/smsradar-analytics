import { formatDisplayDate } from '../utils/dates'
import { formatNumber } from '../utils/format'

export const CHART_HEIGHT = 300
const FONT = "'Inter Variable', Inter, Arial, sans-serif"
const AXIS = { colors: '#6B7280', fontSize: '12px', fontFamily: FONT }

const shortDate = (iso) => {
  const [, m, d] = String(iso).split('-')
  return d && m ? `${d}.${m}` : String(iso)
}
const fullDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso)) ? formatDisplayDate(String(iso)) : String(iso))
const valueOrDash = (v) => formatNumber(v ?? null)

/** Shared options: recessive grid/axes, thin marks, legend for ≥2 series, hover tooltip dataviz. */
export function timeChartOptions(data, type, stacked = false) {
  const multi = data.series.length > 1
  return {
    chart: {
      type,
      stacked,
      fontFamily: FONT,
      toolbar: { show: false },
      zoom: { enabled: false },
      animations: { enabled: false },
      parentHeightOffset: 0,
    },
    colors: data.series.map((s) => s.color),
    stroke:
      type === 'bar'
        ? { show: true, width: 2, colors: ['#FFFFFF'] } // 2px surface gap between fills
        : { width: 2, curve: 'straight', dashArray: data.series.map((s) => s.dash ?? 0) },
    fill: type === 'area' ? { type: 'solid', opacity: 0.15 } : { type: 'solid', opacity: 1 },
    markers: { size: 0, hover: { size: 5 } },
    dataLabels: { enabled: false },
    plotOptions: {
      bar: {
        columnWidth: '60%',
        borderRadius: 4,
        borderRadiusApplication: 'end',
        borderRadiusWhenStacked: 'last',
      },
    },
    grid: { borderColor: '#E5E7EB', strokeDashArray: 3, xaxis: { lines: { show: false } } },
    xaxis: {
      categories: data.categories,
      tickPlacement: 'on',
      labels: { style: AXIS, rotate: 0, hideOverlappingLabels: true, formatter: (v) => shortDate(v) },
      axisBorder: { color: '#E5E7EB' },
      axisTicks: { show: false },
      tooltip: { enabled: false },
    },
    yaxis: { labels: { style: AXIS, formatter: (v) => formatNumber(Math.round(v)) }, min: 0, forceNiceScale: true },
    legend: {
      show: multi,
      showForSingleSeries: false,
      position: 'top',
      horizontalAlign: 'left',
      fontSize: '13px',
      markers: { size: 6 },
      onItemClick: { toggleDataSeries: true },
    },
    tooltip: {
      shared: type !== 'bar' || stacked,
      intersect: false,
      x: { formatter: (_v, opts) => fullDate(data.categories[opts?.dataPointIndex ?? 0] ?? '') },
      y: { formatter: (v) => valueOrDash(v) },
    },
    states: { active: { filter: { type: 'none' } } },
  }
}

export function donutOptions(data) {
  const total = data.values.reduce((a, b) => a + b, 0)
  return {
    chart: { type: 'donut', fontFamily: FONT, animations: { enabled: false }, parentHeightOffset: 0 },
    labels: data.labels,
    colors: data.colors,
    stroke: { width: 2, colors: ['#FFFFFF'] },
    legend: { show: true, position: 'bottom', fontSize: '13px', markers: { size: 6 } },
    dataLabels: { enabled: true, formatter: (pct) => (pct >= 5 ? `${Math.round(pct)}%` : '') },
    plotOptions: {
      pie: {
        donut: {
          size: '62%',
          labels: {
            show: true,
            total: { show: true, label: 'Cəmi', formatter: () => formatNumber(total) },
            value: { formatter: (v) => formatNumber(Number(v)) },
          },
        },
      },
    },
    tooltip: { y: { formatter: (v) => formatNumber(v) } },
  }
}

/**
 * Month-by-month chart (Abunəlik analitikası): per month one column per group (its series
 * stacked; `series[].group`) or ungrouped columns side by side; one y-axis.
 * The legend is HTML above the chart (never wraps out of order); one shared tooltip lists the
 * month from `data.tooltip(i)`. `onSelect(seriesIndex, monthIndex)` (optional) opens a drill-down.
 */
export function monthlyChartOptions(data, onSelect) {
  const row = (r) =>
    `<div style="display:flex;align-items:center;gap:8px;padding:2px 0;${r.indent ? 'padding-left:16px;' : ''}${r.divider ? 'border-top:1px solid #E5E7EB;margin-top:4px;padding-top:6px;' : ''}">` +
    `<span style="width:8px;height:8px;flex:none;border-radius:9999px;background:${r.color ?? 'transparent'}"></span>` +
    `<span style="flex:1;${r.indent ? 'color:#6B7280' : 'color:#374151'}">${r.name}</span>` +
    `<span style="font-variant-numeric:tabular-nums;${r.strong ? 'font-weight:600;' : ''}color:#111827">${r.value}</span></div>`
  return {
    chart: {
      type: 'bar',
      stacked: data.stacked,
      fontFamily: FONT,
      toolbar: { show: false },
      zoom: { enabled: false },
      animations: { enabled: false },
      parentHeightOffset: 0,
      ...(onSelect ? { events: { dataPointSelection: (_e, _c, opts) => onSelect(opts.seriesIndex, opts.dataPointIndex) } } : {}),
    },
    colors: data.series.map((s) => s.color),
    stroke: { show: true, width: data.stacked ? 2 : 1, colors: ['#FFFFFF'] }, // surface gap between fills
    fill: { type: 'solid', opacity: 1 },
    dataLabels: { enabled: false },
    legend: { show: false },
    plotOptions: {
      bar: {
        columnWidth: data.stacked && data.groups.length === 1 ? '55%' : '75%',
        borderRadius: data.stacked ? 4 : 3,
        borderRadiusApplication: 'end',
        borderRadiusWhenStacked: 'last',
      },
    },
    grid: { borderColor: '#E5E7EB', strokeDashArray: 3, xaxis: { lines: { show: false } } },
    xaxis: {
      categories: data.categories,
      labels: { style: AXIS, rotate: 0, hideOverlappingLabels: true },
      axisBorder: { color: '#E5E7EB' },
      axisTicks: { show: false },
      tooltip: { enabled: false },
    },
    yaxis: { min: 0, forceNiceScale: true, labels: { style: AXIS, formatter: (v) => formatNumber(Math.round(v)) } },
    tooltip: {
      shared: true,
      intersect: false,
      custom: ({ dataPointIndex: i }) =>
        `<div style="padding:8px 12px;min-width:240px;font-size:13px"><div style="font-weight:600;margin-bottom:4px;color:#111827">${data.titles[i]}</div>${data.notes?.[i] ? `<div style="margin-bottom:4px;font-size:12px;color:#6B7280">${data.notes[i]}</div>` : ''}${data.tooltip(i).map(row).join('')}</div>`,
    },
    states: { active: { filter: { type: 'none' } } },
  }
}
