"use client";

import { useEffect, useRef, useState } from "react";
import { SNOWFALL, isActive } from "@/lib/festive";

type Flake = { x: number; y: number; r: number; speed: number; drift: number; phase: number; alpha: number; crystal: boolean; spin: number };

// Light snowfall over the whole page during the Christmas season. Clicks pass straight through it.
export function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setEnabled(isActive(SNOWFALL) && !reduceMotion);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;

    const makeFlake = (y?: number): Flake => ({
      x: Math.random() * width,
      y: y ?? Math.random() * height,
      // About 1 in 5 flakes is a larger six-armed crystal; the rest are soft round flakes.
      ...(Math.random() < 0.2
        ? { crystal: true, r: 5 + Math.random() * 4 }
        : { crystal: false, r: 1.6 + Math.random() * 2.6 }),
      spin: Math.random() * Math.PI,
      speed: 0.4 + Math.random() * 1.1,
      drift: 0.3 + Math.random() * 0.8,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.55 + Math.random() * 0.45,
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Fewer flakes on phones to keep scrolling smooth.
      const count = Math.round(Math.min(140, (width * height) / 9000));
      flakes = Array.from({ length: count }, () => makeFlake());
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.speed;
        f.phase += 0.01;
        f.x += Math.sin(f.phase) * f.drift * 0.5;
        if (f.y > height + 10) Object.assign(f, makeFlake(-10));
        if (f.x > width + 5) f.x = -5;
        if (f.x < -5) f.x = width + 5;

        // White snow with a cool grey shadow, so it reads as snow on the light cream background.
        ctx.shadowColor = "rgba(70,85,110,0.6)";
        ctx.shadowBlur = 4;
        if (f.crystal) {
          f.spin += 0.004;
          ctx.strokeStyle = `rgba(255,255,255,${f.alpha})`;
          ctx.lineWidth = 1.4;
          ctx.lineCap = "round";
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = f.spin + (i * Math.PI) / 3;
            const cos = Math.cos(a);
            const sin = Math.sin(a);
            ctx.moveTo(f.x, f.y);
            ctx.lineTo(f.x + cos * f.r, f.y + sin * f.r);
            // Small side branches on each arm.
            const bx = f.x + cos * f.r * 0.6;
            const by = f.y + sin * f.r * 0.6;
            const b = f.r * 0.3;
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(a + 0.7) * b, by + Math.sin(a + 0.7) * b);
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(a - 0.7) * b, by + Math.sin(a - 0.7) * b);
          }
          ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(255,255,255,${f.alpha})`;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      frame = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    };

    resize();
    frame = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled]);

  if (!enabled) return null;

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[45] h-full w-full" />;
}
