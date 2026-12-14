'use client';
import { useEffect, useRef } from 'react';
import {
  Chart,
  BarController,
  LineController,
  PieController,
  DoughnutController,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';

Chart.register(BarController, LineController, PieController, DoughnutController, BarElement, LineElement, PointElement, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler);

export const PALETTE = ['#7c3aed', '#0ea5e9', '#f97316', '#10b981', '#ec4899', '#eab308', '#6366f1', '#14b8a6', '#ef4444', '#84cc16', '#a855f7', '#f59e0b'];

export function fmtNum(v, format) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (typeof v !== 'number') return String(v);
  if (format === 'percent') return `${Math.round(v * 10) / 10}%`;
  const abs = Math.abs(v);
  const s = abs >= 1e7 ? `${(v / 1e7).toFixed(2)} Cr` : abs >= 1e5 ? `${(v / 1e5).toFixed(2)} L` : v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return format === 'currency' ? `₹${s}` : s;
}

export default function ChartBox({ type = 'bar', labels = [], values = [], series = 'Value', height = 300, onPick, chartRef }) {
  const canvas = useRef(null);
  const chart = useRef(null);

  useEffect(() => {
    const isPie = type === 'pie' || type === 'doughnut';
    const kind = type === 'hbar' ? 'bar' : type;
    const colors = isPie ? labels.map((_, i) => PALETTE[i % PALETTE.length]) : type === 'line' ? PALETTE[1] : labels.map((_, i) => PALETTE[i % PALETTE.length]);
    chart.current?.destroy();
    chart.current = new Chart(canvas.current, {
      type: kind,
      data: {
        labels,
        datasets: [
          {
            label: series,
            data: values,
            backgroundColor: type === 'line' ? 'rgba(14,165,233,.15)' : colors,
            borderColor: type === 'line' ? PALETTE[1] : isPie ? '#fff' : colors,
            borderWidth: isPie ? 3 : type === 'line' ? 3 : 0,
            borderRadius: type === 'bar' || type === 'hbar' ? 8 : 0,
            fill: type === 'line',
            tension: 0.35,
            pointRadius: type === 'line' ? 4 : 0,
            pointBackgroundColor: PALETTE[1],
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: type === 'hbar' ? 'y' : 'x',
        animation: { duration: 700 },
        plugins: {
          legend: { display: isPie, position: 'right', labels: { font: { size: 13, weight: 600 }, boxWidth: 14 } },
          tooltip: { callbacks: { label: (c) => ` ${c.label}: ${fmtNum(c.raw)}` }, titleFont: { size: 14 }, bodyFont: { size: 14 }, padding: 10 },
        },
        scales: isPie
          ? {}
          : {
              x: { grid: { display: type === 'hbar' }, ticks: { font: { size: 12, weight: 600 }, maxRotation: 45, autoSkip: true } },
              y: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 12 }, callback: (v) => (type === 'hbar' ? labels[v] : fmtNum(v)) } },
            },
        onClick: (_, els) => {
          if (els.length && onPick) onPick(labels[els[0].index]);
        },
        onHover: (e, els) => {
          e.native.target.style.cursor = els.length && onPick ? 'pointer' : 'default';
        },
      },
    });
    if (chartRef) chartRef.current = chart.current;
    return () => chart.current?.destroy();
  }, [type, JSON.stringify(labels), JSON.stringify(values), series]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ position: 'relative', height }}>
      <canvas ref={canvas} />
    </div>
  );
}
