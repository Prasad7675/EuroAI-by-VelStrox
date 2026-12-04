/* EuroAI · pixel-mosaic koi
   Fish are rasterised onto a coarse grid, so every body is made of square "pixels".
   They wander, whip their tails, leave fading trails and steer around the interface
   (any element marked data-koi-avoid, plus panels on the other pages and the pointer). */
(() => {
'use strict';
const cv = document.getElementById('koi');
if (!cv) return;
const ctx = cv.getContext('2d', { alpha: true });
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const AVOID = '[data-koi-avoid],.panel,.drop-zone,.page-title,.page-sub,.empty';

/* colour roles per theme (o orange, w white/ink, r red, k dark, y gold, p pale gold, a amber, g grey) */
const THEMES = {
  dark:  { o: [255,112,70], w: [233,233,241], r: [216,66,40], k: [74,74,84], y: [238,186,38], p: [255,234,154], a: [242,142,32], g: [136,136,148] },
  light: { o: [240,92,52],  w: [44,44,52],    r: [200,40,26], k: [18,18,22], y: [214,160,20], p: [238,198,92],  a: [222,112,22], g: [124,124,134] },
};
/* koi "kinds": base colour + two patch colours + noise thresholds */
const KINDS = {
  sanke:  { base: 'o', hi: 'w', lo: 'k', hiT: .64, loT: .17, head: 'w' },
  kohaku: { base: 'w', hi: 'o', lo: 'r', hiT: .46, loT: -1,  head: 'o', deep: 'r' },
  ogon:   { base: 'y', hi: 'p', lo: 'a', hiT: .66, loT: .2 },
  shiro:  { base: 'g', hi: 'w', lo: 'k', hiT: .6,  loT: .18 },
};
const ORDER = ['sanke', 'kohaku', 'ogon', 'shiro', 'sanke', 'kohaku'];

let W = 0, H = 0, dpr = 1, cell = 10, cols = 0, rows = 0, theme = 'dark';
let alpha, rgb, flag, active = [], stampId = 0, stamp;
let fish = [], rects = [], frame = 0, last = 0, raf = 0;
let dimNow = 1, dimTarget = 1, room = 0, roomNow = 0;
const ptr = { x: -999, y: -999, on: false };

/* ───────── tiny helpers ───────── */
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const smooth = t => t * t * (3 - 2 * t);
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/* ───────── fish ───────── */
class Koi {
  constructor(kind, i) {
    this.kind = KINDS[kind]; this.seed = (Math.random() * 1e4) | 0; this.n = 24;
    this.L = cell * rnd(24, 30); this.hw = cell * rnd(2.1, 2.6);
    this.base = cell * rnd(3.6, 4.6); this.wmax = this.base / (this.L * .9); this.wt = rnd(0, 50); this.phase = rnd(0, 6);
    this.s1 = rnd(0, 6); this.s2 = rnd(0, 6);
    const a = (i / ORDER.length) * Math.PI * 2 + rnd(-.4, .4);
    this.x = W / 2 + Math.cos(a) * W * .38; this.y = H / 2 + Math.sin(a) * H * .38;
    this.th = Math.atan2(H / 2 - this.y, W / 2 - this.x) + Math.PI / 2 * (i % 2 ? 1 : -1) + rnd(-.5, .5);
    this.pts = Array.from({ length: this.n }, () => ({ x: this.x, y: this.y }));
    this.out = Array.from({ length: this.n }, () => ({ x: 0, y: 0 }));
    const d = this.L / (this.n - 1);
    for (let k = 0; k < this.n; k++) { this.pts[k].x = this.x - Math.cos(this.th) * d * k; this.pts[k].y = this.y - Math.sin(this.th) * d * k; }
  }
  step(dt) {
    this.wt += dt;
    const L = this.L, m = cell * 1.5 + roomNow * cell * 6 + L * .08;
    const wm = this.wmax; let turn = (Math.sin(this.wt * .31 + this.s1) * .5 + Math.sin(this.wt * .83 + this.s2) * .35) * wm * .75;
    const dx = Math.cos(this.th), dy = Math.sin(this.th);
    for (const r of rects) {
      const x0 = r.l - m, x1 = r.r + m, y0 = r.t - m, y1 = r.b + m;
      let danger = 0;
      for (const k of [.4, .9, 1.4, 2]) {
        const px = this.x + dx * L * k, py = this.y + dy * L * k;
        if (px > x0 && px < x1 && py > y0 && py < y1) { danger = Math.max(danger, 2.4 - k); }
      }
      const cx = (r.l + r.r) / 2, cy = (r.t + r.b) / 2;
      if (danger) {
        const side = Math.sign(dx * (cy - this.y) - dy * (cx - this.x)) || 1;
        turn += -side * wm * .9 * danger;
      }
      if (this.x > x0 && this.x < x1 && this.y > y0 && this.y < y1) {         /* head inside: shove out */
        const ex = Math.min(this.x - x0, x1 - this.x), ey = Math.min(this.y - y0, y1 - this.y);
        const sp = this.base * 2.2 * dt;
        if (ex < ey) this.x += (this.x < cx ? -1 : 1) * sp; else this.y += (this.y < cy ? -1 : 1) * sp;
      }
    }
    /* stay roughly on screen: steer home once clearly outside */
    const pad = L * .3;
    if (this.x < -pad || this.x > W + pad || this.y < -pad || this.y > H + pad) {
      turn += clamp(angDiff(this.th, Math.atan2(H / 2 - this.y, W / 2 - this.x)) * 1.2, -wm * 1.4, wm * 1.4);
    }
    this.th += clamp(turn, -wm * 1.5, wm * 1.5) * dt;
    const v = this.base * (.85 + .35 * Math.sin(this.wt * .45 + this.s2)) * (1 + roomNow * .35);
    this.x += Math.cos(this.th) * v * dt; this.y += Math.sin(this.th) * v * dt;
    this.phase += dt * (3.1 + v / this.base * 1.3);
    /* spine follows the head at a fixed spacing */
    const p = this.pts, d = L / (this.n - 1);
    p[0].x = this.x; p[0].y = this.y;
    for (let i = 1; i < this.n; i++) {
      let ax = p[i].x - p[i - 1].x, ay = p[i].y - p[i - 1].y; const l = Math.hypot(ax, ay) || 1;
      p[i].x = p[i - 1].x + ax / l * d; p[i].y = p[i - 1].y + ay / l * d;
    }
    /* tail whip: displaced copy of the spine */
    const o = this.out, amp = cell * 1.7;
    for (let i = 0; i < this.n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(this.n - 1, i + 1)];
      let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const f = i / (this.n - 1), off = Math.sin(this.phase - i * .27) * amp * (.12 + .88 * Math.pow(f, 1.6));
      o[i].x = p[i].x - ty * off; o[i].y = p[i].y + tx * off; o[i].tx = tx; o[i].ty = ty;
    }
  }
  widthAt(t) {
    const W0 = this.hw;
    if (t < .74) { const x = t / .74; return W0 * Math.pow(Math.sin(Math.PI * Math.min(1, x * .8 + .1)), .72); }
    if (t < .82) return W0 * (.36 - (t - .74) / .08 * .12);
    const u = (t - .82) / .18; return W0 * (.24 + .9 * Math.pow(u, .85));
  }
  colorAt(t, lat, cellKey) {
    const K = this.kind, th = THEMES[theme];
    const x = t * this.L / cell / 3.2, y = (lat + 1) * 1.15;
    const n = vnoise(x, y, this.seed) * .75 + vnoise(x * 2.1, y * 2.1, this.seed + 7) * .25;
    let role = K.base;
    if (n > K.hiT) role = K.hi; else if (n < K.loT) role = K.lo;
    if (K.deep && n > .78) role = K.deep;
    if (t < .13 && K.head) role = K.head;
    if (t > .8) role = n > .5 ? K.base : K.hi;                                /* paler tail fin */
    const c = th[role], v = .86 + .14 * hash(cellKey, 3, this.seed);
    const fin = t > .8 ? .62 : 1;
    return [c[0] * v, c[1] * v, c[2] * v, fin];
  }
  paint() {
    const o = this.out, n = this.n, step = cell * .38;
    for (let i = 0; i < n - 1; i++) {
      const a = o[i], b = o[i + 1], seg = Math.hypot(b.x - a.x, b.y - a.y), cnt = Math.max(1, Math.ceil(seg / step));
      for (let s = 0; s < cnt; s++) {
        const f = s / cnt, t = (i + f) / (n - 1);
        const px = a.x + (b.x - a.x) * f, py = a.y + (b.y - a.y) * f;
        let nx = -(a.ty + (b.ty - a.ty) * f), ny = a.tx + (b.tx - a.tx) * f;
        const hw = this.widthAt(t);
        for (let u = -hw; u <= hw; u += cell * .45) {
          const lat = hw ? u / hw : 0;
          if (t > .93 && Math.abs(lat) < .28 * (t - .9) * 9) continue;           /* forked tail notch */
          this.put(px + nx * u, py + ny * u, t, lat);
        }
        if (t > .2 && t < .27 && s % 2 === 0) {                                  /* pectoral fins */
          const flap = Math.sin(this.phase * .9) * .35;
          for (const sd of [-1, 1]) for (let k = 0; k < 4; k++)
            this.put(px + nx * sd * (hw + cell * (.5 + k * .38 * (1 + flap))) - a.tx * cell * k * .8, py + ny * sd * (hw + cell * (.5 + k * .38 * (1 + flap))) - a.ty * cell * k * .8, .9, 0, .5);
        }
      }
    }
    if (Math.random() < .3) {                                                     /* stray pixels */
      const q = o[(Math.random() * n) | 0], g = THEMES[theme][this.kind.base];
      const ix = Math.floor((q.x + rnd(-5, 5) * cell) / cell), iy = Math.floor((q.y + rnd(-5, 5) * cell) / cell);
      lit(ix, iy, g, rnd(.25, .5));
    }
  }
  put(x, y, t, lat, boost) {
    const ix = Math.floor(x / cell), iy = Math.floor(y / cell);
    if (ix < 0 || iy < 0 || ix >= cols || iy >= rows) return;
    const idx = iy * cols + ix; if (stamp[idx] === stampId) return; stamp[idx] = stampId;
    const c = this.colorAt(t, lat, idx);
    lit(ix, iy, c, (boost || 1) * c[3]);
  }
}
function lit(ix, iy, c, a) {
  if (ix < 0 || iy < 0 || ix >= cols || iy >= rows) return;
  const i = iy * cols + ix;
  if (a > alpha[i]) alpha[i] = a;
  rgb[i * 3] = c[0]; rgb[i * 3 + 1] = c[1]; rgb[i * 3 + 2] = c[2];
  if (!flag[i]) { flag[i] = 1; active.push(i); }
}

/* ───────── scene ───────── */
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cell = clamp(Math.round(W / 140), 7, 11);
  cols = Math.ceil(W / cell) + 1; rows = Math.ceil(H / cell) + 1;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  alpha = new Float32Array(cols * rows); rgb = new Uint8ClampedArray(cols * rows * 3);
  flag = new Uint8Array(cols * rows); stamp = new Uint32Array(cols * rows); active = [];
  document.documentElement.style.setProperty('--cell', cell + 'px');
  const count = W < 520 ? 3 : W < 900 ? 4 : W < 1200 ? 5 : 6;
  fish = ORDER.slice(0, count).map((k, i) => new Koi(k, i));
  readRects(); warm();
}
function warm() { for (let i = 0; i < 100; i++) { readRects(); fish.forEach(f => f.step(1 / 30)); } }

function readRects() {
  const list = [];
  document.querySelectorAll(AVOID).forEach(el => {
    if (el.hasAttribute('data-koi-skip') || !el.getClientRects().length) return;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity < .05) return;
    const r = el.getBoundingClientRect(); if (r.width < 24 || r.height < 12) return;
    list.push({ l: Math.max(0, r.left), r: Math.min(W, r.right), t: Math.max(0, r.top), b: Math.min(H, r.bottom) });
  });
  if (ptr.on) list.push({ l: ptr.x - 60, r: ptr.x + 60, t: ptr.y - 60, b: ptr.y + 60 });
  rects = list;
}

function draw(dt) {
  ctx.clearRect(0, 0, W, H);
  stampId++;
  for (const f of fish) f.paint();
  const decay = Math.exp(-dt * 5.2), g = cell - 1.6, out = [];
  ctx.globalAlpha = 1;
  const base = theme === 'dark' ? 1 : .94;
  for (let k = 0; k < active.length; k++) {
    const i = active[k]; let a = alpha[i];
    if (a < .04) { alpha[i] = 0; flag[i] = 0; continue; }
    ctx.fillStyle = `rgba(${rgb[i * 3]},${rgb[i * 3 + 1]},${rgb[i * 3 + 2]},${(a * dimNow * base).toFixed(3)})`;
    ctx.fillRect((i % cols) * cell + .8, ((i / cols) | 0) * cell + .8, g, g);
    alpha[i] = a * decay; out.push(i);
  }
  active = out;
}

function tick(now) {
  raf = requestAnimationFrame(tick);
  const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
  if (!(frame++ % 12)) readRects();
  dimNow += (dimTarget - dimNow) * Math.min(1, dt * 3);
  roomNow += (room - roomNow) * Math.min(1, dt * 2.5);
  fish.forEach(f => f.step(dt));
  draw(dt);
}
function still() { for (let i = 0; i < 6; i++) { fish.forEach(f => f.step(1 / 30)); draw(1 / 30); } }

/* ───────── public hooks used by app.js ───────── */
window.koi = {
  setTheme(t) { theme = t === 'light' ? 'light' : 'dark'; },
  setMode(m) { dimTarget = m === 'idle' ? 1 : m === 'chat' ? .3 : .3; if (reduced) { dimNow = dimTarget; still(); } },
  setRoom(v) { room = v ? 1 : 0; },
};

theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { resize(); if (reduced) still(); }, 150); });
addEventListener('pointermove', e => { ptr.on = e.pointerType === 'mouse'; ptr.x = e.clientX; ptr.y = e.clientY; }, { passive: true });
document.addEventListener('mouseleave', () => { ptr.on = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else if (!reduced) { last = performance.now(); raf = requestAnimationFrame(tick); } });
document.fonts && document.fonts.ready.then(readRects);
resize();
if (reduced) still(); else raf = requestAnimationFrame(tick);
})();
