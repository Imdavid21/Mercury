"use client";

import { useEffect, useRef } from "react";

/**
 * The Mercury mark as a field of dots floating on a liquid. A small fluid simulation runs on the same grid as the
 * dots. The pointer stirs it, the mark smears along the current, and surface tension pulls it back together.
 * One quad and one tiny texture per frame, so it stays cheap. It rests off screen, shows one still frame to people
 * who ask for less motion, and leaves a plain black hero where WebGL is missing.
 */
const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `precision highp float;
uniform vec2 R;uniform vec2 G;uniform float P;uniform sampler2D S;
void main(){
  vec2 q=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/P;
  vec2 cell=floor(q);
  vec4 s=texture2D(S,(cell+.5)/G);
  float r=s.r*.5;
  float a=1.-smoothstep(r-.75/P,r+.75/P,length(q-cell-.5));
  vec3 c=mix(vec3(1.),vec3(.45,.89,.62),s.g);
  gl_FragColor=vec4(c*a*s.b,1.);
}`;

/** The mark's four strokes, on its own 24 unit square. */
const STROKES = [
  [5, 18, 5, 6],
  [5, 6, 12, 13],
  [12, 13, 19, 6],
  [19, 6, 19, 18],
];
const HALF = 1.75;

/** Distance from a point to the mark's outline, negative inside. */
function outside(x: number, y: number) {
  let d = 1e9;
  for (const [ax, ay, bx, by] of STROKES) {
    const ux = bx - ax;
    const uy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy)));
    d = Math.min(d, Math.hypot(x - ax - ux * t, y - ay - uy * t));
  }
  return d - HALF;
}

export function LiquidMark({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const [uR, uG, uP] = [u("R"), u("G"), u("P")];

    // The grid: one cell for each dot. Velocity (vx, vy) is in cells a second; (dx, dy) is how far the liquid at a
    // cell has been carried from where it belongs.
    let w = 0;
    let h = 0;
    let pitch = 9;
    let mark = { x: 0, y: 0, unit: 1 };
    let vx = new Float32Array(0);
    let vy = vx, dx = vx, dy = vx, ax = vx, ay = vx, pr = vx, div = vx;
    let px = new Uint8Array(0);

    const size = () => {
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.max(1, Math.round(cw * ratio));
      const H = Math.max(1, Math.round(ch * ratio));
      if (canvas.width === W && canvas.height === H && w) return;
      canvas.width = W;
      canvas.height = H;
      gl.viewport(0, 0, W, H);
      const wide = cw >= 1024;
      pitch = wide ? Math.max(9, cw / 170) : 7;
      w = Math.ceil(cw / pitch) + 1;
      h = Math.ceil(ch / pitch) + 1;
      const n = w * h;
      [vx, vy, dx, dy, ax, ay, pr, div] = Array.from({ length: 8 }, () => new Float32Array(n));
      px = new Uint8Array(n * 4);
      const unit = wide ? Math.min(cw * 0.37, ch * 0.68) / 17.5 : Math.min(cw * 0.78, ch * 0.42) / 17.5;
      mark = { x: (wide ? Math.min(cw * 0.765, cw / 2 + 390) : cw / 2) / pitch, y: (wide ? ch * 0.42 : 84 + unit * 7.75) / pitch, unit: unit / pitch };
      gl.uniform2f(uR, W, H);
      gl.uniform2f(uG, w, h);
      gl.uniform1f(uP, pitch * ratio);
    };

    const sample = (f: Float32Array, x: number, y: number) => {
      x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x;
      y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
      const i = x | 0;
      const j = y | 0;
      const s = x - i;
      const t = y - j;
      const k = i + j * w;
      return (f[k] * (1 - s) + f[k + 1] * s) * (1 - t) + (f[k + w] * (1 - s) + f[k + w + 1] * s) * t;
    };
    /** Drag the liquid around a point along (fx, fy). */
    const stir = (cx: number, cy: number, fx: number, fy: number, rad: number) => {
      const reach = Math.ceil(rad * 2.4);
      for (let j = Math.max(1, Math.floor(cy) - reach); j < Math.min(h - 1, cy + reach); j++)
        for (let i = Math.max(1, Math.floor(cx) - reach); i < Math.min(w - 1, cx + reach); i++) {
          const g = Math.exp(-((i - cx) ** 2 + (j - cy) ** 2) / (rad * rad));
          vx[i + j * w] += (fx - vx[i + j * w]) * g;
          vy[i + j * w] += (fy - vy[i + j * w]) * g;
        }
    };
    /** Push outward from a point. */
    const burst = (cx: number, cy: number, force: number, rad: number) => {
      for (let j = 1; j < h - 1; j++)
        for (let i = 1; i < w - 1; i++) {
          const ox = i - cx;
          const oy = j - cy;
          const g = Math.exp(-(ox * ox + oy * oy) / (rad * rad)) * force;
          const l = Math.hypot(ox, oy) || 1;
          // Outward with a twist, since a flow that cannot be squeezed has to go round.
          vx[i + j * w] += ((ox * 0.6 - oy) / l) * g;
          vy[i + j * w] += ((oy * 0.6 + ox) / l) * g;
        }
    };
    const flow = (dt: number) => {
      // Keep the flow incompressible, which is what makes it curl instead of just sliding.
      for (let j = 1; j < h - 1; j++)
        for (let i = 1, k = 1 + j * w; i < w - 1; i++, k++) div[k] = (vx[k + 1] - vx[k - 1] + vy[k + w] - vy[k - w]) * 0.5;
      for (let it = 0; it < 14; it++)
        for (let j = 1; j < h - 1; j++) for (let i = 1, k = 1 + j * w; i < w - 1; i++, k++) pr[k] = (pr[k - 1] + pr[k + 1] + pr[k - w] + pr[k + w] - div[k]) * 0.25;
      for (let j = 1; j < h - 1; j++)
        for (let i = 1, k = 1 + j * w; i < w - 1; i++, k++) {
          vx[k] -= (pr[k + 1] - pr[k - 1]) * 0.5;
          vy[k] -= (pr[k + w] - pr[k - w]) * 0.5;
        }
      const drag = Math.exp(-dt * 0.9);
      for (let j = 0, k = 0; j < h; j++)
        for (let i = 0; i < w; i++, k++) {
          const bx = i - vx[k] * dt;
          const by = j - vy[k] * dt;
          ax[k] = sample(vx, bx, by) * drag;
          ay[k] = sample(vy, bx, by) * drag;
        }
      const home = Math.exp(-dt * 0.85);
      for (let j = 0, k = 0; j < h; j++)
        for (let i = 0; i < w; i++, k++) {
          const mx = vx[k] * dt;
          const my = vy[k] * dt;
          div[k] = (sample(dx, i - mx, j - my) + mx) * home;
          pr[k] = (sample(dy, i - mx, j - my) + my) * home;
        }
      [dx, div] = [div, dx];
      [dy, pr] = [pr, dy];
      pr.fill(0);
      [vx, ax] = [ax, vx];
      [vy, ay] = [ay, vy];
    };

    const paint = (t: number) => {
      for (let j = 0, k = 0; j < h; j++)
        for (let i = 0; i < w; i++, k++) {
          const x = (i - dx[k] - mark.x) / mark.unit + 12;
          const y = (j - dy[k] - mark.y) / mark.unit + 12;
          const d = outside(x, y);
          const ink = d < -0.45 ? 1 : d > 0.75 ? 0 : 1 - (d + 0.45) / 1.2;
          const speed = Math.min(1, Math.hypot(vx[k], vy[k]) / 26);
          // Light rolling over the surface, so the dots breathe even when nothing stirs them.
          const swell = 0.5 + 0.5 * Math.sin(x * 0.42 + y * 0.3 - t * 0.9 + 1.4 * Math.sin(y * 0.24 + t * 0.35));
          const bed = 0.17 + 0.07 * swell + 0.42 * speed;
          const top = 0.5 + 0.46 * swell;
          px[k * 4] = 255 * Math.min(1, bed + (top - bed) * ink);
          px[k * 4 + 1] = 255 * Math.min(1, speed * 1.5);
          px[k * 4 + 2] = 255 * (ink + (1 - ink) * (0.2 + 0.7 * speed));
          px[k * 4 + 3] = 255;
        }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hand = { x: 0, y: 0, on: false, at: -1e9 };
    let clock = 0;
    let last = 0;
    let frame = 0;
    let visible = true;

    const step = (dt: number) => {
      clock += dt;
      // Left alone, a slow current wanders through the mark.
      if (performance.now() - hand.at > 1800) {
        const a = clock * 0.55;
        const X = (s: number) => mark.x + Math.sin(s) * mark.unit * 9;
        const Y = (s: number) => mark.y + Math.sin(s * 1.7 + 0.6) * mark.unit * 6;
        stir(X(a), Y(a), (X(a + 0.01) - X(a)) * 100 * 0.62, (Y(a + 0.01) - Y(a)) * 100 * 0.62, mark.unit * 1.9);
      }
      flow(dt);
    };
    const tick = (now: number) => {
      const dt = last ? Math.min(0.033, (now - last) / 1000) : 0.016;
      last = now;
      size();
      step(dt);
      paint(clock);
      frame = visible && !still.matches ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (still.matches) {
        size();
        dx.fill(0);
        dy.fill(0);
        paint(0);
      } else if (visible) frame = requestAnimationFrame(tick);
    };

    const where = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      return { x: (e.clientX - b.left) / pitch, y: (e.clientY - b.top) / pitch };
    };
    const move = (e: PointerEvent) => {
      if (!frame) return;
      const p = where(e);
      const now = performance.now();
      const dt = (now - hand.at) / 1000;
      if (dt < 0.12 && p.y < h) {
        const cap = (v: number) => Math.max(-95, Math.min(95, v));
        stir(p.x, p.y, cap(((p.x - hand.x) / Math.max(dt, 0.008)) * 0.8), cap(((p.y - hand.y) / Math.max(dt, 0.008)) * 0.8), mark.unit * 1.5);
      }
      Object.assign(hand, p, { at: now });
    };
    const press = (e: PointerEvent) => {
      if (!frame) return;
      const p = where(e);
      if (p.y < h) burst(p.x, p.y, 70, mark.unit * 3.2);
      hand.at = performance.now();
    };

    const seen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      wake();
    });
    seen.observe(canvas);
    const resized = new ResizeObserver(() => still.matches && wake());
    resized.observe(canvas);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", press, { passive: true });
    still.addEventListener("change", wake);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", press);
      still.removeEventListener("change", wake);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={`h-full w-full ${className}`} />;
}
