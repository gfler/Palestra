// Montagna viva: il cielo segue l'energia del giorno, lo scalatore segue l'anno.
const cv = document.getElementById('scene'), g = cv.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lit = {};
let visible = true, energy = 80, target = 0, climb = 0, W = 0, H = 0, last = 0;
const rnd = (i) => { const x = Math.sin(i * 91.7) * 43758.5; return x - Math.floor(x); };
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t))})`;
const PATH = [[.62, .94], [.72, .9], [.58, .8], [.8, .74], [.66, .66], [.82, .57], [.7, .49], [.74, .34]];

function size() {
  const d = Math.min(devicePixelRatio || 1, 2);
  W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
}
new ResizeObserver(() => { size(); draw(performance.now()); }).observe(cv);

function point(t) {
  const n = PATH.length - 1, i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i;
  return [0, 1].map((k) => (PATH[i][k] + (PATH[i + 1][k] - PATH[i][k]) * f) * (k ? H : W));
}
function ridge(base, amp, seed, color, t) {
  g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= W + 20; x += 20) {
    const y = base * H - amp * H * (Math.sin((x + t) / 70 + seed) * .5 + Math.sin((x + t) / 31 + seed * 2) * .25 + .5);
    g.lineTo(x, y);
  }
  g.lineTo(W, H); g.fill();
}
function draw(now) {
  const t = still ? 0 : now / 1000, k = energy / 100;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, mix([9, 7, 30], [62, 54, 140], k));
  sky.addColorStop(.6, mix([30, 22, 74], [190, 92, 150], k));
  sky.addColorStop(1, mix([62, 40, 98], [255, 164, 108], k));
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    g.globalAlpha = (1 - k * .8) * (.5 + .5 * Math.sin(t * 2 + i));
    g.fillStyle = '#fff'; g.fillRect(rnd(i) * W, rnd(i + 99) * H * .6, 1.6, 1.6);
  }
  g.globalAlpha = 1;
  // sole quando c'è energia, luna quando scende
  const sx = W * (H < 200 ? .5 : .2), sy = H * (.62 - k * .3);
  g.shadowBlur = 35; g.shadowColor = k > .34 ? '#ffd36e' : '#cfd6ff';
  g.fillStyle = k > .34 ? '#ffd36e' : '#e8ecff';
  g.beginPath(); g.arc(sx, sy, 20, 0, 7); g.fill(); g.shadowBlur = 0;
  // aurora nelle sere stanche, nuvole nelle giornate piene
  for (let j = 0; j < 3; j++) {
    g.strokeStyle = `rgba(99,230,180,${(1 - k) * .16})`; g.lineWidth = 14 - j * 3; g.beginPath();
    for (let x = 0; x <= W + 20; x += 20) g.lineTo(x, H * (.2 + j * .06) + Math.sin(x / 60 + t * .5 + j * 2) * 14);
    g.stroke();
  }
  g.fillStyle = `rgba(255,255,255,${.06 + k * .12})`;
  for (let j = 0; j < 4; j++) {
    const cx = ((rnd(j + 40) * W + t * (4 + j * 2)) % (W + 140)) - 70, cy = H * (.14 + rnd(j + 50) * .3);
    g.beginPath();
    [[0, 0, 13], [18, -6, 16], [38, 0, 12], [20, 3, 14]].forEach(([dx, dy, r]) => { g.moveTo(cx + dx + r, cy + dy); g.arc(cx + dx, cy + dy, r, 0, 7); });
    g.fill();
  }
  const s = (t % 9) / .9; // stella cadente ogni tanto
  if (s < 1 && k < .7) { g.strokeStyle = `rgba(255,255,255,${1 - s})`; g.lineWidth = 2; g.beginPath(); const x = W * (.35 + s * .35), y = H * (.08 + s * .18); g.moveTo(x, y); g.lineTo(x - 26, y - 13); g.stroke(); }
  ridge(.74, .2, 1, mix([42, 30, 92], [128, 84, 160], k), t * 2);
  // vetta
  const px = W * .74, py = H * .34;
  g.fillStyle = mix([36, 27, 80], [78, 54, 128], k);
  g.beginPath(); g.moveTo(W * .2, H); g.lineTo(px, py); g.lineTo(W * 1.2, H); g.fill();
  g.fillStyle = '#f4f1ff'; g.beginPath(); g.moveTo(px, py);
  [[.83, .47], [.78, .45], [.74, .5], [.7, .45], [.66, .47]].forEach(([x, y]) => g.lineTo(W * x, H * y)); g.fill();
  ridge(.95, .12, 4, '#1d1548', t * 5);
  g.fillStyle = '#140f36';
  for (let j = 0; j < 14; j++) {
    const x = rnd(j + 70) * W * .5, y = H * (.9 + rnd(j + 80) * .12), s2 = 14 + rnd(j + 90) * 20;
    g.beginPath(); g.moveTo(x, y - s2); g.lineTo(x + s2 * .35, y); g.lineTo(x - s2 * .35, y); g.fill();
  }
  // sentiero e lanterne
  g.setLineDash([3, 6]); g.strokeStyle = '#ffffff66'; g.lineWidth = 2; g.beginPath();
  PATH.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * W, y * H)); g.stroke(); g.setLineDash([]);
  for (let m = 1; m <= 11; m++) {
    const [x, y] = point(m / 12), on = climb >= m / 12;
    g.shadowBlur = on ? 14 : 0; g.shadowColor = '#ffd36e'; g.fillStyle = on ? '#ffd36e' : '#ffffff55';
    g.beginPath(); g.arc(x, y, on ? 3.5 + Math.sin(t * 3 + m) * .6 : 2.2, 0, 7); g.fill();
    // l'anello si allarga nel momento in cui la lanterna si accende
    if (on && !lit[m]) lit[m] = now > 4000 ? now : -1;
    const p = (now - lit[m]) / 700;
    if (on && !still && lit[m] > 0 && p < 1) { g.strokeStyle = `rgba(255,211,110,${1 - p})`; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 4 + 18 * p, 0, 7); g.stroke(); }
  }
  g.shadowBlur = 0;
  // bandiera
  g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 24); g.stroke();
  g.fillStyle = '#ff8a68'; g.beginPath(); g.moveTo(px, py - 24); g.quadraticCurveTo(px + 10, py - 24 + Math.sin(t * 4) * 4, px + 20, py - 18); g.lineTo(px, py - 12); g.fill();
  // scalatore con zaino
  const [x, y] = point(climb), b = Math.sin(t * 3) * 1.5;
  g.fillStyle = '#63e6b4'; g.fillRect(x - 10, y - 17 + b, 6, 10);
  g.fillStyle = '#ff8a68'; g.fillRect(x - 5, y - 18 + b, 10, 13);
  g.fillStyle = '#ffd9bd'; g.beginPath(); g.arc(x, y - 23 + b, 6, 0, 7); g.fill();
  g.strokeStyle = '#f4f1ff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - 2, y - 5); g.lineTo(x - 5, y + 3); g.moveTo(x + 2, y - 5); g.lineTo(x + 5, y + 3); g.stroke();
  // nell'aria: neve, petali, lucciole o foglie secondo la stagione
  const m = new Date().getMonth(), season = m < 2 || m === 11 ? '#ffffff' : m < 5 ? '#ffb7c9' : m < 8 ? '#ffe58a' : '#ff9d5c';
  for (let i = 0; i < 40; i++) {
    g.globalAlpha = .6; g.fillStyle = season;
    g.fillRect((rnd(i + 7) * W + Math.sin(t + i) * 12) % W, (rnd(i + 3) * H + t * (8 + rnd(i) * 14)) % H, 2, 2);
  }
  g.globalAlpha = 1;
}
function loop(now) {
  if (!document.hidden && visible && now - last > 33) { last = now; climb += (target - climb) * .05; draw(now); }
  requestAnimationFrame(loop);
}
export function setScene(e, progress) {
  energy = e; target = progress;
  if (still) { climb = progress; draw(0); }
}
new IntersectionObserver(([x]) => { visible = x.isIntersecting; }).observe(cv);
if (!still) requestAnimationFrame(loop);
