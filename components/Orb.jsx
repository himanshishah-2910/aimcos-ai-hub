'use client';
import { useEffect, useRef } from 'react';
import { getLevel } from '@/lib/voice';

const PALETTE = {
  idle: ['#8b5cf6', '#6366f1', '#ec4899'],
  listening: ['#10b981', '#22d3ee', '#84cc16'],
  hearing: ['#22c55e', '#06b6d4', '#facc15'],
  thinking: ['#f59e0b', '#f97316', '#eab308'],
  speaking: ['#06b6d4', '#8b5cf6', '#ec4899'],
  paused: ['#94a3b8', '#64748b', '#a78bfa'],
};

export default function Orb({ status = 'idle', size = 260, onClick }) {
  const ref = useRef(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);
    let raf;
    let level = 0;
    const t0 = performance.now();
    const draw = (now) => {
      const t = (now - t0) / 1000;
      const st = statusRef.current;
      const target =
        st === 'speaking'
          ? getLevel()
          : st === 'listening' || st === 'hearing'
          ? 0.12 + Math.sin(t * 3) * 0.04 + getLevel() * 0.8
          : st === 'thinking'
          ? 0.12
          : 0.05;
      level += (target - level) * 0.18;
      const [c1, c2, c3] = PALETTE[st] || PALETTE.idle;
      const cx = size / 2;
      const cy = size / 2;
      const R = size * 0.28;
      ctx.clearRect(0, 0, size, size);

      // outer glow
      const glow = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, size * 0.5);
      glow.addColorStop(0, c1 + '66');
      glow.addColorStop(1, c1 + '00');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.5, 0, Math.PI * 2);
      ctx.fill();

      // rings
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        const rr = R * (1.15 + k * 0.16) + level * 30 * (k + 1) * 0.5;
        const pts = 120;
        for (let i = 0; i <= pts; i++) {
          const a = (i / pts) * Math.PI * 2;
          const wob =
            Math.sin(a * (3 + k) + t * (1.4 + k * 0.6)) * (4 + level * 26) +
            Math.cos(a * (5 - k) - t * 1.1) * (2 + level * 14);
          const r = rr + wob;
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = [c1, c2, c3][k] + (k === 0 ? 'cc' : '88');
        ctx.lineWidth = 3 - k * 0.7;
        ctx.stroke();
      }

      // core blob
      ctx.beginPath();
      const pts = 90;
      for (let i = 0; i <= pts; i++) {
        const a = (i / pts) * Math.PI * 2;
        const wob = Math.sin(a * 4 + t * 2) * (3 + level * 18) + Math.sin(a * 7 - t * 3) * (1.5 + level * 9);
        const r = R + wob + level * 14;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      const core = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      core.addColorStop(0, c1);
      core.addColorStop(0.55, c2);
      core.addColorStop(1, c3);
      ctx.fillStyle = core;
      ctx.shadowColor = c1;
      ctx.shadowBlur = 40;
      ctx.fill();
      ctx.shadowBlur = 0;

      // shine
      const shine = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, 2, cx - R * 0.2, cy - R * 0.2, R);
      shine.addColorStop(0, 'rgba(255,255,255,0.75)');
      shine.addColorStop(0.4, 'rgba(255,255,255,0.12)');
      shine.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      // thinking spinner dots
      if (st === 'thinking') {
        for (let i = 0; i < 8; i++) {
          const a = t * 3 + (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.fillStyle = `rgba(255,255,255,${0.25 + (i / 8) * 0.75})`;
          ctx.arc(cx + Math.cos(a) * R * 0.55, cy + Math.sin(a) * R * 0.55, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <canvas
      ref={ref}
      onClick={onClick}
      style={{ width: size, height: size, cursor: onClick ? 'pointer' : 'default', display: 'block' }}
      aria-label={`AI agent ${status}`}
    />
  );
}

export const STATUS_TEXT = {
  idle: { en: 'Ready', hi: 'तैयार', gu: 'તૈયાર' },
  listening: { en: 'Listening… speak in any language', hi: 'सुन रही हूँ… किसी भी भाषा में बोलिए', gu: 'સાંભળું છું… કોઈ પણ ભાષામાં બોલો' },
  hearing: { en: 'Hearing you…', hi: 'सुन रही हूँ…', gu: 'સાંભળું છું…' },
  thinking: { en: 'Thinking…', hi: 'सोच रही हूँ…', gu: 'વિચારું છું…' },
  speaking: { en: 'Speaking…', hi: 'बोल रही हूँ…', gu: 'બોલું છું…' },
  paused: { en: 'Paused — tap mic to continue', hi: 'रुका हुआ — माइक दबाएँ', gu: 'થોભ્યું — માઈક દબાવો' },
};
