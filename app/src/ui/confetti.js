// A confetti burst from a point on the screen (Settings → Confetti; views/SetRow.jsx fires it on a set logged at or above its rep target).
// One fixed canvas, created on first use, idle (no animation frames) when nothing is flying.

const PALETTE = ['#10b981', '#34d399', '#a7f3d0', '#fbbf24', '#fde68a', '#f472b6', '#fb7185', '#8b93ff', '#60a5fa', '#f3f5f7'];
// Each color with a darker shade for the back face, so a tumbling piece catches the light.
const COLORS = PALETTE.map((c) => [c, shade(c, 0.62)]);
const G = 0.32;          // gravity, px/frame² at 60 fps
const COUNT = 160;

let canvas, ctx, dpr = 1, raf = 0, last = 0;
let parts = [];
let rings = [];

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s) => Math.round(((n >> s) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

function ensure() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:1000';
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  resize();
  addEventListener('resize', resize);
}

function resize() {
  dpr = Math.min(devicePixelRatio || 1, 3);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}

/** Burst confetti from (x, y), in viewport px. */
export function confetti(x, y) {
  ensure();
  rings.push({ x, y, age: 0 });
  // Aim the cone away from the nearer side edge so most of it stays on screen.
  const lean = ((innerWidth / 2 - x) / (innerWidth / 2)) * 0.45;
  for (let i = 0; i < COUNT; i++) {
    const r = Math.random();
    const shape = r < 0.46 ? 'rect' : r < 0.7 ? 'ribbon' : r < 0.9 ? 'dot' : 'star';
    const inner = i < COUNT * 0.25;           // a quarter sprays all around the point, the rest shoots up
    const angle = inner ? rand(0, Math.PI * 2) : -Math.PI / 2 + lean + rand(-1.1, 1.1);
    const speed = inner ? rand(2, 7) : rand(7, 19) * (0.75 + 0.25 * Math.random());
    const [c, back] = pick(COLORS);
    parts.push({
      shape, c, back,
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: shape === 'dot' ? rand(2.5, 4.2) : shape === 'star' ? rand(4, 6.5) : shape === 'ribbon' ? rand(14, 24) : rand(6, 10),
      rot: rand(0, Math.PI * 2),
      vr: rand(-0.25, 0.25),
      flip: rand(0, Math.PI * 2),
      vflip: rand(0.08, shape === 'ribbon' ? 0.32 : 0.22),
      wob: rand(0, Math.PI * 2),
      vwob: rand(0.05, 0.12),
      wobAmp: shape === 'dot' ? 0.3 : rand(0.6, 1.6),
      drag: shape === 'dot' ? 0.988 : 0.972,
      term: shape === 'dot' ? rand(4.5, 6) : shape === 'ribbon' ? rand(1.6, 2.6) : rand(2.2, 3.6),   // falling speed cap: paper floats
      life: rand(2200, 3400),
      age: -rand(0, 60),                     // stagger the launch a hair so it reads as an explosion, not a stamp
    });
  }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
}

function frame(now) {
  const dt = Math.min(now - last, 50);
  last = now;
  const f = dt / 16.667;
  const W = innerWidth, H = innerHeight;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  rings = rings.filter((g) => (g.age += dt) < 520);
  for (const g of rings) drawRing(g);

  parts = parts.filter((p) => {
    p.age += dt;
    if (p.age < 0) return true;
    const d = Math.pow(p.drag, f);
    p.vx *= d;
    p.vy = p.vy * d + G * f;
    if (p.vy > p.term) p.vy += (p.term - p.vy) * 0.12 * f;     // air catches the paper as it falls
    p.wob += p.vwob * f;
    const sway = p.vy > 0 ? Math.sin(p.wob) * p.wobAmp : 0;
    p.x += (p.vx + sway) * f;
    p.y += p.vy * f;
    p.rot += p.vr * f;
    p.flip += p.vflip * f;
    if (p.age > p.life || p.y > H + 40) return false;
    draw(p);
    return true;
  });

  if (parts.length || rings.length) raf = requestAnimationFrame(frame);
  else { raf = 0; ctx.clearRect(0, 0, W, H); }
}

function draw(p) {
  const fadeAt = p.life * 0.72;
  const alpha = p.age > fadeAt ? 1 - (p.age - fadeAt) / (p.life - fadeAt) : 1;
  const pop = Math.min(1, p.age / 90);         // grow in over the first 90 ms
  const tilt = Math.cos(p.flip);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(pop, pop);
  ctx.fillStyle = ctx.strokeStyle = tilt >= 0 ? p.c : p.back;
  const s = p.size;
  if (p.shape === 'rect') {
    ctx.scale(1, tilt);
    ctx.fillRect(-s / 2, -s * 0.32, s, s * 0.64);
  } else if (p.shape === 'ribbon') {
    // A curling streamer: the curl follows the flip phase.
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s / 2, 0);
    ctx.bezierCurveTo(-s / 6, Math.sin(p.flip) * 7, s / 6, -Math.sin(p.flip) * 7, s / 2, 0);
    ctx.stroke();
  } else if (p.shape === 'dot') {
    ctx.scale(1, Math.max(0.25, Math.abs(tilt)));
    ctx.beginPath();
    ctx.arc(0, 0, s, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.scale(tilt, 1);
    star(s);
    ctx.fill();
  }
  ctx.restore();
}

function star(r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

// The burst's shockwave: a soft flash and an expanding ring.
function drawRing(g) {
  const t = g.age / 520;
  ctx.save();
  if (g.age < 180) {
    const ft = g.age / 180;
    ctx.globalAlpha = 0.45 * (1 - ft);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(g.x, g.y, 10 + 22 * easeOut(ft), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1 - t;
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 5 * (1 - t) + 0.5;
  ctx.beginPath();
  ctx.arc(g.x, g.y, 8 + 70 * easeOut(t), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
