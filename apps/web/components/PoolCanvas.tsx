"use client";

// The live pool, drawn on a canvas: every dot is a recent deposit, placed by
// time (30 days ago on the left, now on the right). Deposits that match the
// amount light up in the risk colour and a thread joins each one to "you".
//
// Colours come from the theme's CSS variables, so light and dark both work and
// a theme switch redraws. Threads grow in over a moment in answer to typing,
// except with reduced motion. Nothing here touches the network.

import type { Risk } from "@ail/core";
import { useEffect, useRef } from "react";
import type { PoolLayout } from "@/lib/pool";

const DRAW_MS = 420;

type Palette = { dim: string; tone: string; toneBg: string };

function palette(el: Element, risk: Risk | null): Palette {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const key = risk ?? "low";
  return { dim: v("--color-dim"), tone: v(`--color-risk-${key}`), toneBg: v(`--color-risk-${key}-bg`) };
}

export function PoolCanvas({
  layout,
  risk,
  height,
  label,
  dotScale = 1,
}: {
  layout: PoolLayout | null;
  risk: Risk | null;
  /** CSS pixels. */
  height: number;
  /** What the picture shows, for screen readers. */
  label: string;
  /** Smaller dots for a small strip. */
  dotScale?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progress = useRef(1);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let cancelled = false;

    const draw = () => {
      const w = wrap.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, height);
      if (!layout) return;
      const c = palette(wrap, risk);
      // Leave room on the right for the "you" marker.
      const left = 14;
      const right = w - 46;
      const px = (x: number) => left + x * (right - left);
      const py = (y: number) => y * height;
      const ax = w - 24;
      const ay = height / 2;

      ctx.fillStyle = c.dim;
      const r = 2.1 * dotScale;
      for (const p of layout.idle) {
        ctx.beginPath();
        ctx.arc(px(p.x), py(p.y), r, 0, Math.PI * 2);
        ctx.fill();
      }

      const t = progress.current;
      if (layout.hits.length > 0) {
        ctx.strokeStyle = c.tone;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (const p of layout.hits) {
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax + (px(p.x) - ax) * t, ay + (py(p.y) - ay) * t);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
        const hr = 4.6 * dotScale;
        for (const p of layout.hits) {
          ctx.fillStyle = c.toneBg;
          ctx.beginPath();
          ctx.arc(px(p.x), py(p.y), hr + 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = c.tone;
          ctx.beginPath();
          ctx.arc(px(p.x), py(p.y), hr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !layout || layout.hits.length === 0) {
      progress.current = 1;
      draw();
    } else {
      const start = performance.now();
      progress.current = 0;
      const step = (now: number) => {
        if (cancelled) return;
        const k = Math.min(1, (now - start) / DRAW_MS);
        progress.current = 1 - Math.pow(1 - k, 3);
        draw();
        if (k < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }

    const ro = new ResizeObserver(() => draw());
    ro.observe(wrap);
    // Redraw in the new colours when the device or the header toggle changes theme.
    const scheme = window.matchMedia("(prefers-color-scheme: light)");
    scheme.addEventListener("change", draw);
    const toggle = new MutationObserver(() => draw());
    toggle.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      scheme.removeEventListener("change", draw);
      toggle.disconnect();
    };
  }, [layout, risk, height, dotScale]);

  return (
    <div ref={wrapRef} className="relative w-full" style={{ height }}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 h-full w-full" />
      <span
        aria-hidden="true"
        className="absolute grid h-7 w-7 place-items-center rounded-full bg-ink text-[11px] font-bold text-bg"
        style={{ right: 10, top: height / 2 - 14 }}
      >
        You
      </span>
    </div>
  );
}
