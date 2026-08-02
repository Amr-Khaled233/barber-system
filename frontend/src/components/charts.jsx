import {
  ResponsiveContainer,
  AreaChart, Area,
  BarChart, Bar,
  PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { useI18n } from '../i18n/index.jsx';
import { CHART_COLORS, formatNumber } from '../utils/format.js';

/**
 * Charts read their colours from the active theme rather than hard-coding
 * light-mode defaults — otherwise axis labels vanish in dark mode.
 */
function useChartTheme() {
  const { isDark } = useTheme();
  return {
    grid: isDark ? '#2A303C' : '#E9ECF2',
    axis: isDark ? '#8590A6' : '#66728B',
    tooltipBg: isDark ? '#1A1D25' : '#FFFFFF',
    tooltipBorder: isDark ? '#39404E' : '#D5D9E2',
    tooltipText: isDark ? '#ECEEF2' : '#1A1D25',
  };
}

function ChartTooltip({ active, payload, label, formatter }) {
  const c = useChartTheme();
  if (!active || !payload?.length) return null;

  return (
    <div
      className="rounded-lg px-3 py-2 text-xs shadow-lift"
      style={{ background: c.tooltipBg, border: `1px solid ${c.tooltipBorder}`, color: c.tooltipText }}
      dir="ltr"
    >
      <p className="font-bold mb-1.5">{label}</p>
      {payload.map((entry) => (
        <div key={entry.dataKey ?? entry.name} className="flex items-center gap-2 py-0.5">
          <span className="w-2 h-2 rounded-full" style={{ background: entry.color }} />
          <span className="opacity-70">{entry.name}:</span>
          <span className="font-semibold tabular-nums">
            {formatter ? formatter(entry.value) : formatNumber(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------ Area chart
export function RevenueAreaChart({ data, series, height = 280, formatter }) {
  const c = useChartTheme();

  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART_COLORS[i]} stopOpacity={0.35} />
              <stop offset="100%" stopColor={CHART_COLORS[i]} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>

        <CartesianGrid strokeDasharray="3 3" stroke={c.grid} vertical={false} />
        <XAxis
          dataKey="bucket"
          tick={{ fill: c.axis, fontSize: 11 }}
          tickLine={false}
          axisLine={{ stroke: c.grid }}
          tickFormatter={(v) => String(v).slice(5)}
          minTickGap={20}
        />
        <YAxis
          tick={{ fill: c.axis, fontSize: 11 }}
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v)}
        />
        <Tooltip content={<ChartTooltip formatter={formatter} />} />
        <Legend
          wrapperStyle={{ fontSize: 12, color: c.axis, paddingTop: 8 }}
          iconType="circle"
          iconSize={8}
        />

        {series.map((s, i) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stroke={CHART_COLORS[i]}
            strokeWidth={2}
            fill={`url(#grad-${s.key})`}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2 }}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

// ------------------------------------------------------------- Bar chart
export function ComparisonBarChart({ data, series, xKey = 'name', height = 300, formatter, layout = 'horizontal' }) {
  const c = useChartTheme();
  const isVertical = layout === 'vertical';

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        layout={layout}
        margin={{ top: 8, right: 12, left: isVertical ? 8 : -18, bottom: 0 }}
        barGap={4}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={c.grid} vertical={isVertical} horizontal={!isVertical} />

        {isVertical ? (
          <>
            <XAxis type="number" tick={{ fill: c.axis, fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis
              type="category"
              dataKey={xKey}
              tick={{ fill: c.axis, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={110}
            />
          </>
        ) : (
          <>
            <XAxis
              dataKey={xKey}
              tick={{ fill: c.axis, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: c.grid }}
              interval={0}
              height={50}
              angle={-15}
              textAnchor="end"
            />
            <YAxis
              tick={{ fill: c.axis, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v)}
            />
          </>
        )}

        <Tooltip content={<ChartTooltip formatter={formatter} />} cursor={{ fill: c.grid, opacity: 0.35 }} />
        <Legend wrapperStyle={{ fontSize: 12, color: c.axis, paddingTop: 8 }} iconType="circle" iconSize={8} />

        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} fill={CHART_COLORS[i]} radius={[6, 6, 0, 0]} maxBarSize={44} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

// ------------------------------------------------------------- Pie chart
export function DonutChart({ data, dataKey = 'value', nameKey = 'name', height = 260, formatter }) {
  const c = useChartTheme();
  const { isRtl } = useI18n();

  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={data}
          dataKey={dataKey}
          nameKey={nameKey}
          innerRadius="55%"
          outerRadius="82%"
          paddingAngle={2}
          stroke="none"
        >
          {data.map((_, i) => (
            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip content={<ChartTooltip formatter={formatter} />} />
        <Legend
          layout="vertical"
          align={isRtl ? 'left' : 'right'}
          verticalAlign="middle"
          wrapperStyle={{ fontSize: 12, color: c.axis }}
          iconType="circle"
          iconSize={8}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
