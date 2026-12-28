// Montagna viva: il cielo segue l'energia del giorno, lo scalatore segue l'anno.
// Strati a profondità diverse (parallasse con lo scorrimento e il tocco), aloni e nebbia.
const cv = document.getElementById('scene'), g = cv.getContext('2d');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let still = motion.matches;
const lit = {};
let visible = true, energy = 80, target = 0, climb = 0, W = 0, H = 0, last = 0, tilt = 0, aim = 0, running = false;
const rnd = (i) => { const x = Math.sin(i * 91.7) * 43758.5; return x - Math.floor(x); };
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t))})`;
// il sentiero parte a destra del testo dell'altitudine
const PATH = [[.7, .95], [.78, .9], [.66, .82], [.83, .74], [.7, .66], [.83, .57], [.71, .49], [.74, .34]];

function size() {
  const d = Math.min(devicePixelRatio || 1, 2);
  W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
}
new ResizeObserver(() => { size(); draw(performance.now()); }).observe(cv);

function point(t) {
  const n = PATH.length - 1, i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i;
  return [0, 1].map((k) => (PATH[i][k] + (PATH[i + 1][k] - PATH[i][k]) * f) * (k ? H : W));
}
// profondità 0..1: più è vicino, più si sposta
let ox = 0, oy = 0;
const layer = (depth, f) => { g.save(); g.translate(ox * depth, oy * depth); f(); g.restore(); };
function ridge(base, amp, seed, color, t, step = 14) {
  g.fillStyle = color; g.beginPath(); g.moveTo(-40, H + 90);
  for (let x = -40; x <= W + 40; x += step) {
    const y = base * H - amp * H * (Math.sin((x + t) / 70 + seed) * .5 + Math.sin((x + t) / 31 + seed * 2) * .25 + .5);
    g.lineTo(x, y);
  }
  g.lineTo(W + 40, H + 90); g.fill();
}
function glow(x, y, r, color) {
  const h = g.createRadialGradient(x, y, 0, x, y, r);
  h.addColorStop(0, color); h.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = h; g.fillRect(x - r, y - r, r * 2, r * 2);
}
function fog(y, height, alpha, t, seed) {
  for (let i = 0; i < 4; i++) {
    const x = ((rnd(seed + i) * W + t * (6 + i * 3)) % (W + 320)) - 160;
    g.save(); g.translate(x, y + rnd(seed + i + 9) * 12); g.scale(1, height / 130);
    glow(0, 0, 130, `rgba(220,205,255,${alpha})`); g.restore();
  }
}
function draw(now) {
  const t = still ? 0 : now / 1000, k = energy / 100;
  ox = still ? 0 : tilt * 14 + Math.sin(t / 7) * 3; oy = still ? 0 : Math.min(scrollY, 260) * .22;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, mix([7, 5, 26], [48, 46, 130], k));
  sky.addColorStop(.55, mix([30, 22, 74], [176, 86, 158], k));
  sky.addColorStop(1, mix([66, 42, 104], [255, 170, 108], k));
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  layer(.1, () => {
    for (let i = 0; i < 90; i++) {
      g.globalAlpha = (1 - k * .8) * (.5 + .5 * Math.sin(t * (1 + rnd(i) * 2) + i));
      g.fillStyle = '#fff'; const s = rnd(i + 5) > .9 ? 2.4 : 1.3; g.fillRect(rnd(i) * W, rnd(i + 99) * H * .62, s, s);
    }
    g.globalAlpha = 1;
    // aurora: nastri sfumati nelle sere stanche
    if (k < .95) for (let j = 0; j < 3; j++) {
      const top = H * (.12 + j * .07), a = (1 - k) * .3;
      const band = g.createLinearGradient(0, top - 10, 0, top + 55);
      band.addColorStop(0, 'rgba(99,230,180,0)'); band.addColorStop(.3, j === 2 ? `rgba(167,139,250,${a})` : `rgba(99,230,180,${a})`); band.addColorStop(1, 'rgba(99,230,180,0)');
      g.fillStyle = band; g.beginPath();
      for (let x = -20; x <= W + 30; x += 16) g.lineTo(x, top + Math.sin(x / 60 + t * .5 + j * 2) * 14);
      for (let x = W + 30; x >= -20; x -= 16) g.lineTo(x, top + 48 + Math.sin(x / 48 + t * .4 + j) * 10);
      g.fill();
    }
    const s = (t % 9) / .9; // stella cadente ogni tanto
    if (!still && s < 1 && k < .7) { g.strokeStyle = `rgba(255,255,255,${1 - s})`; g.lineWidth = 2; g.beginPath(); const x = W * (.35 + s * .35), y = H * (.08 + s * .18); g.moveTo(x, y); g.lineTo(x - 26, y - 13); g.stroke(); }
  });
  // sole quando c'è energia, luna quando scende, con alone
  layer(.18, () => {
    const sx = W * (H < 200 ? .55 : .24), sy = H * (.6 - k * .28), warm = k > .34;
    glow(sx, sy, 110 + Math.sin(t) * 6, warm ? 'rgba(255,200,110,.5)' : 'rgba(190,200,255,.3)');
    glow(sx, sy, 46, warm ? 'rgba(255,230,160,.75)' : 'rgba(230,235,255,.55)');
    g.strokeStyle = warm ? 'rgba(255,225,160,.22)' : 'rgba(220,228,255,.18)'; g.lineWidth = 1;
    g.beginPath(); g.arc(sx, sy, 34, 0, 7); g.stroke();
    g.fillStyle = warm ? '#ffe08a' : '#e8ecff'; g.beginPath(); g.arc(sx, sy, 19, 0, 7); g.fill();
    if (!warm) { g.fillStyle = '#c9d0ee'; [[-6, -4, 4], [5, 3, 5], [-2, 9, 2.5]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(sx + dx, sy + dy, r, 0, 7); g.fill(); }); }
  });
  layer(.25, () => {
    g.fillStyle = `rgba(255,255,255,${.05 + k * .12})`;
    for (let j = 0; j < 4; j++) {
      const cx = ((rnd(j + 40) * W + t * (4 + j * 2)) % (W + 140)) - 70, cy = H * (.14 + rnd(j + 50) * .3);
      g.beginPath();
      [[0, 0, 13], [18, -6, 16], [38, 0, 12], [20, 3, 14]].forEach(([dx, dy, r]) => { g.moveTo(cx + dx + r, cy + dy); g.arc(cx + dx, cy + dy, r, 0, 7); });
      g.fill();
    }
  });
  layer(.3, () => ridge(.66, .2, 6, mix([52, 40, 108], [170, 112, 176], k), 0));
  layer(.35, () => fog(H * .66, 50, .1 + (1 - k) * .06, t, 200));
  layer(.45, () => ridge(.74, .2, 1, mix([42, 30, 92], [118, 76, 156], k), 30));
  // vetta: versante in luce, versante in ombra e neve
  const px = W * .74, py = H * .34;
  g.fillStyle = mix([44, 34, 94], [104, 70, 150], k); g.beginPath(); g.moveTo(W * .2, H); g.lineTo(px, py); g.lineTo(W * 1.2, H); g.fill();
  g.fillStyle = mix([28, 21, 66], [66, 44, 112], k); g.beginPath(); g.moveTo(px, py); g.lineTo(W * 1.2, H); g.lineTo(W * .78, H); g.lineTo(W * .72, H * .6); g.fill();
  g.fillStyle = '#f4f1ff'; g.beginPath(); g.moveTo(px, py);
  [[.83, .47], [.78, .45], [.74, .5], [.7, .45], [.66, .47]].forEach(([x, y]) => g.lineTo(W * x, H * y)); g.fill();
  g.fillStyle = 'rgba(150,140,200,.45)'; g.beginPath(); g.moveTo(px, py); g.lineTo(W * .83, H * .47); g.lineTo(W * .78, H * .45); g.lineTo(W * .74, H * .5); g.fill();
  layer(.5, () => fog(H * .84, 40, .09 + (1 - k) * .07, t * 1.6, 300));
  layer(.3, () => ridge(.97, .11, 4, mix([29, 21, 72], [46, 30, 92], k), 80));
  // sentiero e lanterne
  g.setLineDash([3, 6]); g.strokeStyle = '#ffffff66'; g.lineWidth = 2; g.beginPath();
  PATH.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * W, y * H)); g.stroke(); g.setLineDash([]);
  for (let m = 1; m <= 11; m++) {
    const [x, y] = point(m / 12), on = climb >= m / 12 - .001;
    if (on) glow(x, y, 16 + Math.sin(t * 2 + m) * 2, 'rgba(255,211,110,.55)');
    g.fillStyle = on ? '#fff0bd' : '#ffffff55';
    g.beginPath(); g.arc(x, y, on ? 3.5 + Math.sin(t * 3 + m) * .6 : 2.2, 0, 7); g.fill();
    // l'anello si allarga nel momento in cui la lanterna si accende
    if (on && !lit[m]) lit[m] = now > 4000 ? now : -1;
    const p = (now - lit[m]) / 700;
    if (on && !still && lit[m] > 0 && p >= 0 && p < 1) { g.strokeStyle = `rgba(255,211,110,${1 - p})`; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 4 + 18 * p, 0, 7); g.stroke(); }
  }
  // bandiera
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 24); g.stroke();
  g.fillStyle = '#ff8a68'; g.beginPath(); g.moveTo(px, py - 24); g.quadraticCurveTo(px + 10, py - 24 + Math.sin(t * 4) * 4, px + 20, py - 18); g.lineTo(px, py - 12); g.fill();
  // scalatore con zaino
  const [x, y] = point(Math.max(0, Math.min(1, climb))), b = Math.sin(t * 3) * 1.5;
  glow(x, y - 12, 26, 'rgba(255,180,120,.35)');
  g.fillStyle = '#63e6b4'; g.fillRect(x - 10, y - 17 + b, 6, 10);
  g.fillStyle = '#ff8a68'; g.fillRect(x - 5, y - 18 + b, 10, 13);
  g.fillStyle = '#ffd9bd'; g.beginPath(); g.arc(x, y - 23 + b, 6, 0, 7); g.fill();
  g.strokeStyle = '#f4f1ff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - 2, y - 5); g.lineTo(x - 5, y + 3); g.moveTo(x + 2, y - 5); g.lineTo(x + 5, y + 3); g.stroke();
  // bosco in primo piano
  layer(.55, () => {
    for (let j = 0; j < 22; j++) {
      const x2 = rnd(j + 70) * W * .52 - 10, y2 = H * (.94 + rnd(j + 80) * .14), s = 14 + rnd(j + 90) * 24;
      g.fillStyle = j % 3 ? '#120d32' : '#19123f';
      for (let n = 0; n < 3; n++) { g.beginPath(); g.moveTo(x2, y2 - s * (1.1 - n * .25)); g.lineTo(x2 + s * (.22 + n * .08), y2 - s * (.45 - n * .25)); g.lineTo(x2 - s * (.22 + n * .08), y2 - s * (.45 - n * .25)); g.fill(); }
    }
  });
  // nell'aria: neve, petali, lucciole o foglie secondo la stagione, su due profondità
  const m = new Date().getMonth(), season = m < 2 || m === 11 ? '#ffffff' : m < 5 ? '#ffb7c9' : m < 8 ? '#ffe58a' : '#ff9d5c';
  for (let i = 0; i < 46; i++) {
    const near = i % 5 === 0, r = near ? 2.2 : 1.1;
    g.globalAlpha = near ? .75 : .45; g.fillStyle = season; g.beginPath();
    g.arc((rnd(i + 7) * W + Math.sin(t + i) * (near ? 20 : 10) + ox + W) % W, (rnd(i + 3) * H + t * (8 + rnd(i) * 14) * (near ? 1.8 : 1)) % H, r, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}
function loop(now) {
  if (still) { running = false; return; }
  if (!document.hidden && visible && now - last > 33) { last = now; climb += (target - climb) * .05; tilt += (aim - tilt) * .06; draw(now); }
  requestAnimationFrame(loop);
}
function start() { if (!still && !running) { running = true; requestAnimationFrame(loop); } }
export function setScene(e, progress) {
  energy = e; target = progress;
  if (still) { climb = progress; draw(0); }
}
new IntersectionObserver(([x]) => { visible = x.isIntersecting; }).observe(cv);
addEventListener('pointermove', (e) => { aim = e.clientX / innerWidth - .5; }, { passive: true });
motion.addEventListener?.('change', () => { still = motion.matches; if (still) { climb = target; draw(0); } start(); });
start();
