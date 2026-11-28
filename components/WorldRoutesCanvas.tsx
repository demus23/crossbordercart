// components/WorldRoutesCanvas.tsx
// Animated background map: Dubai -> Africa, Europe, Asia, North America, Australia.
// Replaces the Africa-only MapCanvas on login/signup. Same look: ivory/navy/brass gold,
// dotted land, dashed gold routes with travelling pulses. Respects reduced motion.
import { useEffect, useRef } from "react";

type LonLat = [number, number];

// Deliberately simplified continent outlines (lon, lat) — decorative, not cartographic.
const LAND: LonLat[][] = [
  // North America
  [[-165, 65], [-140, 70], [-95, 72], [-75, 62], [-60, 50], [-67, 45], [-75, 35], [-80, 25], [-97, 26], [-105, 20], [-95, 16], [-83, 9], [-78, 8], [-90, 15], [-105, 22], [-115, 30], [-124, 40], [-125, 49], [-135, 57], [-150, 60], [-165, 60]],
  // South America
  [[-80, 10], [-60, 10], [-50, 0], [-35, -7], [-40, -22], [-48, -28], [-58, -38], [-65, -55], [-73, -50], [-72, -30], [-71, -18], [-81, -5]],
  // Europe
  [[-10, 36], [-9, 43], [-2, 48], [-5, 58], [5, 62], [15, 70], [30, 71], [40, 66], [40, 45], [28, 41], [22, 37], [12, 38], [3, 43]],
  // UK
  [[-6, 50], [1, 51], [-2, 56], [-5, 58], [-6, 55]],
  // Africa
  [[-17, 15], [-10, 30], [-5, 36], [10, 37], [32, 31], [35, 28], [43, 12], [51, 11], [40, -3], [40, -15], [33, -26], [20, -35], [15, -28], [12, -6], [8, 4], [-8, 4]],
  // Asia
  [[26, 41], [36, 36], [35, 30], [44, 13], [56, 22], [60, 25], [67, 24], [73, 18], [77, 8], [80, 15], [88, 22], [92, 22], [98, 16], [100, 3], [104, 1], [107, 10], [109, 20], [121, 30], [122, 40], [130, 43], [142, 47], [135, 55], [160, 60], [175, 66], [140, 72], [100, 77], [70, 73], [60, 68], [40, 66], [40, 45]],
  // Japan
  [[130, 31], [136, 34], [141, 36], [142, 40], [140, 41], [136, 36], [131, 34]],
  // Australia
  [[114, -22], [122, -18], [130, -12], [137, -12], [142, -11], [146, -19], [153, -26], [150, -37], [140, -38], [132, -32], [116, -35]],
];

const NAVY = "#0F2340";
const GOLD = "#C9A227";
const HUB: LonLat = [55.3, 25.2]; // Dubai

const DESTS: { ll: LonLat; r: number }[] = [
  { ll: [36.8, -1.3], r: 3.5 },   // Nairobi
  { ll: [3.4, 6.5], r: 3.5 },     // Lagos
  { ll: [38.7, 9.0], r: 3.5 },    // Addis Ababa
  { ll: [28.0, -26.2], r: 3.5 },  // Johannesburg
  { ll: [-0.1, 51.5], r: 3.5 },   // London
  { ll: [8.7, 50.1], r: 3 },      // Frankfurt
  { ll: [72.9, 19.1], r: 3.5 },   // Mumbai
  { ll: [103.8, 1.35], r: 3 },    // Singapore
  { ll: [139.7, 35.7], r: 3.5 },  // Tokyo
  { ll: [-74.0, 40.7], r: 3.5 },  // New York
  { ll: [-79.4, 43.7], r: 3 },    // Toronto
  { ll: [151.2, -33.9], r: 3.5 }, // Sydney
];

const LON0 = -170, LON1 = 180, LAT0 = 78, LAT1 = -56;

export default function WorldRoutesCanvas({ opacity = 0.5 }: { opacity?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const raf = useRef<number>(0);

  useEffect(() => {
    const el = ref.current;
    const context = el?.getContext("2d");
    if (!el || !context) return;
    const canvas: HTMLCanvasElement = el;
    const ctx: CanvasRenderingContext2D = context;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0, H = 0, S = 1, OX = 0, OY = 0;
    let landPaths: Path2D[] = [];
    let dots: [number, number][] = [];

    const proj = ([lon, lat]: LonLat): [number, number] => [OX + (lon - LON0) * S, OY + (LAT0 - lat) * S];

    function resize() {
      W = canvas.offsetWidth || window.innerWidth || 900;
      H = canvas.offsetHeight || window.innerHeight || 700;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Fit the map to the viewport, keeping its proportions.
      S = Math.min((W * 0.96) / (LON1 - LON0), (H * 0.86) / (LAT0 - LAT1));
      OX = (W - (LON1 - LON0) * S) / 2;
      OY = (H - (LAT0 - LAT1) * S) / 2;

      landPaths = LAND.map((poly) => {
        const p = new Path2D();
        poly.forEach((ll, i) => {
          const [x, y] = proj(ll);
          if (i === 0) p.moveTo(x, y); else p.lineTo(x, y);
        });
        p.closePath();
        return p;
      });

      // Dotted land texture — computed once per resize.
      dots = [];
      const step = Math.max(9, Math.round(S * 3.2));
      for (let x = OX; x <= W - OX; x += step) {
        for (let y = OY; y <= H - OY; y += step) {
          // isPointInPath tests device pixels; paths are drawn under the dpr transform.
          if (landPaths.some((p) => ctx.isPointInPath(p, x * dpr, y * dpr))) dots.push([x, y]);
        }
      }
    }

    function control(a: [number, number], b: [number, number]): [number, number] {
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // Bow every arc upwards so routes read as flight paths.
      return [mx, my - len * 0.28];
    }

    function bz(a: [number, number], c: [number, number], b: [number, number], t: number): [number, number] {
      const u = 1 - t;
      return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
    }

    const pulses = DESTS.map(() => ({ t: Math.random(), sp: 0.0016 + Math.random() * 0.0012 }));

    function draw() {
      ctx.clearRect(0, 0, W, H);

      landPaths.forEach((p) => {
        ctx.fillStyle = "rgba(15,35,64,0.03)";
        ctx.fill(p);
        ctx.strokeStyle = "rgba(201,162,39,0.28)";
        ctx.lineWidth = 1;
        ctx.stroke(p);
      });

      ctx.fillStyle = "rgba(15,35,64,0.12)";
      for (const [x, y] of dots) {
        ctx.beginPath();
        ctx.arc(x, y, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }

      const hub = proj(HUB);

      DESTS.forEach((d, i) => {
        const p2 = proj(d.ll);
        const c = control(hub, p2);

        ctx.beginPath();
        ctx.moveTo(hub[0], hub[1]);
        ctx.quadraticCurveTo(c[0], c[1], p2[0], p2[1]);
        ctx.strokeStyle = "rgba(201,162,39,0.35)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (!reduceMotion) {
          const pt = pulses[i];
          pt.t = (pt.t + pt.sp) % 1;
          const [px, py] = bz(hub, c, p2, pt.t);
          const pulse = 0.5 + 0.5 * Math.sin(pt.t * Math.PI * 6);
          ctx.beginPath();
          ctx.arc(px, py, 2.5 + pulse, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(201,162,39,${0.6 + pulse * 0.4})`;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px, py, 5 + pulse * 2, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(201,162,39,${0.15 + pulse * 0.15})`;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(p2[0], p2[1], d.r + 3, 0, Math.PI * 2);
        ctx.strokeStyle = NAVY + "40";
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p2[0], p2[1], d.r, 0, Math.PI * 2);
        ctx.fillStyle = NAVY;
        ctx.fill();
      });

      // Dubai hub on top
      ctx.beginPath();
      ctx.arc(hub[0], hub[1], 9, 0, Math.PI * 2);
      ctx.strokeStyle = GOLD + "55";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hub[0], hub[1], 5, 0, Math.PI * 2);
      ctx.fillStyle = GOLD;
      ctx.fill();

      if (!reduceMotion) raf.current = requestAnimationFrame(draw);
    }

    const onResize = () => { resize(); if (reduceMotion) draw(); };

    resize();
    draw();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf.current);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 0, opacity }}
    />
  );
}
