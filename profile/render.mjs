// Draws every profile card twice (light + dark) into profile/cards/ and writes README.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as si from 'simple-icons';
import subsetFont from 'subset-font';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (...a) => path.join(ROOT, ...a);
const cfg = JSON.parse(fs.readFileSync(P('profile/config.json'), 'utf8'));
const OUT = P('profile/cards');
fs.mkdirSync(OUT, { recursive: true });

/* ---------- helpers ---------- */
const f = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const seedOf = (s) => parseInt(crypto.createHash('sha1').update(s).digest('hex').slice(0, 8), 16);
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : n.toLocaleString('en-US'));
const dfmt = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
function wrap(s, max) {
  const lines = [];
  let cur = '';
  for (const w of s.split(/\s+/)) {
    if ((cur + ' ' + w).trim().length > max) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

/* ---------- themes: 5 levels from config, 7 shades for the photo ---------- */
const TH = {};
for (const k of ['light', 'dark']) {
  const c = cfg.colors[k];
  const shade = [c.levels[0]];
  for (let i = 0; i < 6; i++) shade.push(mix(c.levels[1], c.levels[4], i / 5));
  TH[k] = { ...c, shade, key: k };
}

/* ---------- data (real if fetched, otherwise clearly-labelled sample) ---------- */
function sampleData() {
  const r = rng(7);
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 364);
  const days = [];
  for (let i = 0; i < 365; i++) {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i);
    const we = d.getUTCDay() % 6 === 0;
    days.push({ date: d.toISOString().slice(0, 10), count: r() < (we ? 0.3 : 0.7) ? 1 + Math.floor(r() * r() * 11) : 0 });
  }
  for (let i = 210; i < 238; i++) days[i].count = days[i].count || 1 + Math.floor(r() * 4);
  return {
    login: cfg.username,
    stats: { commits: 412, prs: 37, issues: 12, stars: 5, repos: 9, followers: 3 },
    calendar: { total: days.reduce((a, d) => a + d.count, 0), days },
    languages: [{ name: 'Python', size: 38 }, { name: 'JavaScript', size: 24 }, { name: 'Shell', size: 18 }, { name: 'Lua', size: 12 }, { name: 'HTML', size: 8 }],
  };
}
let data = null;
try { data = JSON.parse(fs.readFileSync(P('profile/data/github.json'), 'utf8')); } catch {}
const SAMPLE = !data;
if (SAMPLE) data = sampleData();
console.log(SAMPLE ? 'No fetched data: using sample data (cards are labelled).' : `Using real data fetched ${data.fetchedAt}`);

function streaks(days) {
  let best = { len: 0, s: 0, e: -1 }, cur = 0, s = 0;
  days.forEach((d, i) => { if (d.count > 0) { if (!cur) s = i; cur++; if (cur > best.len) best = { len: cur, s, e: i }; } else cur = 0; });
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  const e = i; let c = 0;
  while (i >= 0 && days[i].count > 0) { c++; i--; }
  return { best, current: { len: c, s: e - c + 1, e } };
}

/* ---------- icons: simple-icons, else a simple line icon ---------- */
const SI = new Map(Object.values(si).filter((v) => v && v.slug && v.path).map((v) => [v.slug, v]));
const ALIAS = { 'docker compose': ['docker'], bash: ['gnubash'] };
const LINE = {
  windows: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
  loop: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  server: '<rect x="3" y="4" width="18" height="6" rx="1"/><rect x="3" y="14" width="18" height="6" rx="1"/><path d="M7 7h.01M7 17h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 10v7M8 7v.01M12 17v-7M12 13a3 3 0 0 1 6 0v4"/>',
  terminal: '<path d="M5 7l5 5-5 5M12 18h7"/>',
};
const LINEKEY = { 'windows server': 'windows', 'ci/cd': 'loop', bind9: 'globe', mail: 'mail', instagram: 'instagram', linkedin: 'linkedin' };
function icon(name, x, y, s, color) {
  const n = name.toLowerCase();
  if (n !== 'mail') {
    for (const sl of ALIAS[n] ?? [n.replace(/[^a-z0-9]/g, '')]) {
      const i = SI.get(sl);
      if (i) return `<path transform="translate(${x} ${y}) scale(${f(s / 24)})" fill="${color}" d="${i.path}"/>`;
    }
  }
  const l = LINE[LINEKEY[n] || 'server'] ?? LINE.server;
  return `<g transform="translate(${x} ${y}) scale(${f(s / 24)})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${l}</g>`;
}

/* ---------- fonts (JetBrains Mono, subset per card) ---------- */
const FONTS = [400, 700].map((w) => ({ w, buf: fs.readFileSync(P(`node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff`)) }));

/* ---------- Card: collects shapes, delay classes and text; writes one SVG ---------- */
class Card {
  constructor(name, w, h, th, { T = 12, title = name } = {}) {
    Object.assign(this, { name, w, h, th, T, title, b: [], ds: new Set(), tx: [], css: '' });
  }
  d(s) { const n = Math.max(0, Math.round(s * 20)); this.ds.add(n); return 'd' + n; }
  add(s) { this.b.push(s); }
  sq(x, y, s, fill, { cls = 'p', delay = 0, r = 2, extra = '' } = {}) {
    this.b.push(`<rect class="${cls} ${this.d(delay)}" x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" rx="${r}" fill="${fill}"${extra}/>`);
  }
  text(x, y, s, { size = 16, fill = this.th.text, weight = 400, anchor = 'start', delay = null } = {}) {
    this.tx.push(s);
    const cls = delay === null ? '' : ` class="f ${this.d(delay)}"`;
    this.b.push(`<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${cls}>${esc(s)}</text>`);
  }
  typed(x, y, s, { size = 16, fill = this.th.text, weight = 400, delay = 0, step = 0.05 } = {}) {
    [...s].forEach((ch, i) => { if (ch !== ' ') this.text(x + i * size * 0.6, y, ch, { size, fill, weight, delay: delay + i * step }); });
  }
  sample() { if (SAMPLE) this.text(this.w - 24, 30, 'Sample data', { size: 11, fill: this.th.muted, anchor: 'end' }); }
  async write(variant = this.th.key) {
    const th = this.th, T = this.T;
    const chars = [...new Set(this.tx.join('') + '0123456789')].join('');
    let faces = '';
    for (const { w, buf } of FONTS) {
      const sub = await subsetFont(buf, chars, { targetFormat: 'woff2' });
      faces += `@font-face{font-family:JB;font-weight:${w};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2')}`;
    }
    const a = (cls, kf, extra = '') => `.${cls}{animation:${kf} ${T}s ease-out infinite backwards;${extra}}`;
    const css = `${faces}text{font-family:JB,'JetBrains Mono',ui-monospace,monospace}
svg{--tp:${th.levels[4]};--sk:${th.text}}
.p,.dr,.fl,.gr,.f{transform-box:fill-box;transform-origin:center}.gr{transform-origin:50% 0}
${a('p', 'pop')}${a('f', 'fade')}${a('dr', 'drop')}${a('fl', 'flip')}${a('gr', 'grow')}
.lit{animation:lit ${T}s ease infinite backwards}.sh{opacity:0;animation:shine ${T}s ease-out infinite backwards}
@keyframes pop{0%{opacity:0;transform:scale(0)}4%{opacity:1;transform:scale(1.25)}6%{transform:scale(1)}88%{opacity:1;transform:scale(1)}94%,100%{opacity:0;transform:scale(0)}}
@keyframes fade{0%{opacity:0}5%{opacity:1}88%{opacity:1}94%,100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-70px)}5%{opacity:1;transform:translateY(4px)}7%{transform:translateY(0)}88%{opacity:1;transform:translateY(0)}94%,100%{opacity:0;transform:translateY(0)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}6%{opacity:1;transform:scaleX(1)}88%{opacity:1;transform:scaleX(1)}94%,100%{opacity:0;transform:scaleX(0)}}
@keyframes grow{0%{transform:scaleY(0)}22%,88%{transform:scaleY(1);opacity:1}94%,100%{transform:scaleY(1);opacity:0}}
@keyframes lit{0%{fill:var(--b)}5%,90%{fill:var(--tp)}96%,100%{fill:var(--b)}}
@keyframes shine{0%{opacity:0}2%{opacity:.55}5%{opacity:0}100%{opacity:0}}
@keyframes streak{0%{fill:var(--b);stroke:transparent}6%,90%{fill:var(--tp);stroke:var(--sk)}96%,100%{fill:var(--b);stroke:transparent}}
${[...this.ds].map((n) => `.d${n}{animation-delay:${f(n * 0.05)}s}`).join('')}
${this.css}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.title)}"><title>${esc(this.title)}</title><style>${css}</style><rect x=".5" y=".5" width="${this.w - 1}" height="${this.h - 1}" rx="14" fill="${th.card}" stroke="${th.border}"/>${this.b.join('')}</svg>`;
    fs.writeFileSync(path.join(OUT, `${this.name}-${variant}.svg`), svg);
  }
}

/* ---------- 5x7 pixel font ---------- */
const PX = {
  A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1C12111111121C', E: '1F10101E10101F', F: '1F10101E101010',
  G: '0E1110171111 0F'.replace(' ', ''), H: '1111111F111111', I: '0E04040404040E', J: '0702020202120C',
  K: '11121418141211', L: '1010101010101F', M: '111B1515111111', N: '11111915131111', O: '0E11111111110E', P: '1E11111E101010',
  Q: '0E11111115120D', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404', U: '1111111111110E', V: '11111111110A04',
  W: '1111111515150A', X: '11110A040A1111', Y: '11110A04040404', Z: '1F010204081 01F'.replace(' ', ''),
  0: '0E11131519110E', 1: '040C040404040E', 2: '0E110102040 81F'.replace(' ', ''), 3: '1F020402011 10E'.replace(' ', ''), 4: '02060A121F0202',
  5: '1F101E0101110E', 6: '0608101E11110E', 7: '1F010204080808', 8: '0E11110E11110E', 9: '0E11110F01020C',
  '-': '0000001F000000', '.': '00000000000004', _: '0000000000001F', ' ': '00000000000000',
};
const glyph = (ch) => { const h = PX[ch] || PX[' ']; return [...Array(7)].map((_, r) => parseInt(h.slice(r * 2, r * 2 + 2), 16)); };

/* ---------- photo -> 40x40 luminance cells (null = background) ---------- */
async function photoCells() {
  const A = cfg.avatarCrop;
  const buf = await sharp(P(cfg.avatar)).rotate().toBuffer();
  const m = await sharp(buf).metadata();
  const left = Math.round(A.left * m.width), top = Math.round(A.top * m.height);
  const size = Math.min(Math.round(A.size * m.width), m.width - left, m.height - top);
  const { data, info } = await sharp(buf).extract({ left, top, width: size, height: size }).resize(40, 40, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const g = []; for (let i = 0; i < data.length; i += info.channels) g.push(data[i]);
  const fg = g.filter((v) => v >= 12).sort((a, b) => a - b);
  const lo = fg[Math.floor(fg.length * 0.03)] ?? 0, hi = fg[Math.floor(fg.length * 0.97)] ?? 255;
  return g.map((v) => (v < 12 ? null : Math.min(1, Math.max(0, (v - lo) / Math.max(1, hi - lo)))));
}
const PHOTO = await photoCells();

/* ---------- cards ---------- */
function header(th) {
  const c = new Card('header', 1280, 420, th, { T: 13, title: `${cfg.name}, ${cfg.role}, ${cfg.location}` });
  // photo: 7 shades; light mode = shadows are the darkest squares, dark mode = highlights are the brightest
  const sh = th.shade, empty = sh[0];
  let bg = '';
  PHOTO.forEach((t, i) => {
    const x = i % 40, y = Math.floor(i / 40), px = 24 + x * 10, py = 10 + y * 10;
    if (t === null) { bg += `<rect x="${px}" y="${py}" width="8" height="8" rx="2"/>`; return; }
    const lv = th.key === 'light' ? 2 + Math.round((1 - t) * 4) : 1 + Math.round(t * 5);
    c.sq(px, py, 8, sh[lv], { delay: ((x + y) / 78) * 2.6 + 0.1 });
  });
  c.b.unshift(`<g fill="${empty}">${bg}</g>`);
  // name on a contribution-graph grid
  const nm = cfg.name.toUpperCase(), wc = nm.length * 6 - 1;
  const p = Math.max(5, Math.min(13, Math.floor(790 / wc))), s = p - 3;
  const cols = Math.floor(790 / p), rows = Math.floor(285 / p), gx = 460, gy = 28;
  const r0 = Math.floor((rows - 7) / 2), c0 = Math.max(0, Math.floor((cols - wc) / 2));
  const on = new Set();
  [...nm].forEach((ch, k) => glyph(ch).forEach((bits, r) => { for (let b = 0; b < 5; b++) if (bits & (16 >> b)) on.add(`${r0 + r},${c0 + k * 6 + b}`); }));
  const R = rng(seedOf(cfg.username)), W = [0.45, 0.3, 0.25];
  const lvl = () => { let v = R(), i = 0; while (i < 2 && v > W[i]) { v -= W[i]; i++; } return i; };
  let stat = '', lit = '', shine = '';
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const x = gx + q * p, y = gy + r * p, base = th.levels[lvl()];
    if (on.has(`${r},${q}`)) {
      const dl = f(0.9 + (q - c0) * 0.035);
      lit += `<rect class="lit" x="${x}" y="${y}" width="${s}" height="${s}" rx="2" fill="${th.levels[th.key === 'light' ? 4 : 4]}" style="--b:${base};animation-delay:${dl}s"/>`;
      shine += `<rect class="sh" x="${x}" y="${y}" width="${s}" height="${s}" rx="2" fill="#fff" style="animation-delay:${f(3.4 + (q - c0) * 0.04)}s"/>`;
    } else stat += `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="2" fill="${base}"/>`;
  }
  c.add(`<g>${stat}</g>${lit}${shine}`);
  c.text(gx, 352, cfg.role, { size: 34, weight: 700, fill: th.levels[3], delay: 3.0 });
  c.sq(gx, 369, 10, th.levels[3], { delay: 3.2 });
  c.text(gx + 20, 379, cfg.location, { size: 18, fill: th.muted, delay: 3.2 });
  c.text(gx, 404, '@' + cfg.username, { size: 14, fill: th.muted, delay: 3.4 });
  return c;
}

function about(th) {
  const rows = cfg.about, rp = 58, top = 118;
  const c = new Card('about', 1280, top + rows.length * rp - 10, th, { T: 12, title: 'About, as a git log' });
  c.text(36, 52, '$ git log --graph', { size: 18, fill: th.muted, delay: 0 });
  c.add(`<rect class="gr ${c.d(0.2)}" x="58.5" y="${top - 14}" width="3" height="${(rows.length - 1) * rp + 14}" fill="${th.levels[2]}"/>`);
  const adv = 17 * 0.6;
  rows.forEach((r, i) => {
    const y = top + i * rp, dl = 0.3 + i * 0.7;
    const hash = crypto.createHash('sha1').update(r.message + r.date).digest('hex').slice(0, 7);
    c.sq(51, y - 15, 18, i === 0 ? th.levels[4] : th.levels[3], { delay: dl, r: 3 });
    c.text(96, y, hash, { size: 17, fill: th.levels[3], delay: dl + 0.1 });
    let mx = 96 + 8 * adv;
    if (i === 0) {
      const t = '(HEAD -> main)', bw = t.length * adv + 16;
      c.add(`<rect class="p ${c.d(dl + 0.15)}" x="${f(mx - 4)}" y="${y - 20}" width="${f(bw)}" height="28" rx="6" fill="${th.levels[1]}" stroke="${th.levels[3]}"/>`);
      c.text(mx + 4, y, t, { size: 17, weight: 700, fill: th.text, delay: dl + 0.2 });
      mx += bw + 8;
    }
    const [pre, ...rest] = r.message.split(': ');
    c.text(mx, y, pre + ':', { size: 17, weight: 700, fill: th.levels[3], delay: dl + 0.2 });
    c.text(mx + (pre.length + 2) * adv, y, rest.join(': '), { size: 17, delay: dl + 0.25 });
    c.text(1244, y, r.date, { size: 15, fill: th.muted, anchor: 'end', delay: dl + 0.3 });
  });
  return c;
}

function stack(th) {
  const items = cfg.stack, rowsN = Math.ceil(items.length / 8), gap = 12, tw = (1200 - 7 * gap) / 8, tH = 112;
  const c = new Card('stack', 1280, 90 + rowsN * (tH + gap) + 12, th, { T: 12, title: 'Tech stack: ' + items.join(', ') });
  c.text(40, 52, '$ ls ~/stack', { size: 18, fill: th.muted, delay: 0 });
  items.forEach((name, i) => {
    const x = 40 + (i % 8) * (tw + gap), y = 78 + Math.floor(i / 8) * (tH + gap), dl = 0.2 + i * 0.12;
    c.add(`<g class="fl ${c.d(dl)}"><rect x="${f(x)}" y="${y}" width="${f(tw)}" height="${tH}" rx="10" fill="${th.levels[0]}" stroke="${th.border}"/>${icon(name, f(x + tw / 2 - 20), y + 20, 40, th.levels[3])}<text x="${f(x + tw / 2)}" y="${y + 92}" font-size="14" fill="${th.text}" text-anchor="middle">${esc(name)}</text></g>`);
    c.tx.push(name);
  });
  return c;
}

function stats(th) {
  const c = new Card('stats', 630, 340, th, { T: 11, title: 'GitHub stats' });
  const S = data.stats, items = [['commits', S.commits], ['PRs', S.prs], ['issues', S.issues], ['stars', S.stars], ['repos', S.repos]];
  const mx = Math.max(...items.map((i) => i[1]), 1), MB = 10;
  const nb = (v) => (v <= 0 ? 0 : Math.max(1, Math.round((Math.log10(v + 1) / Math.log10(mx + 1)) * MB)));
  c.text(28, 44, '$ git shortlog', { size: 16, fill: th.muted, delay: 0 });
  c.sample();
  const cw = 570 / 5, base = 292;
  items.forEach(([lab, v], k) => {
    const n = nb(v), cx = 30 + cw * k + cw / 2, d0 = 0.3 + k * 0.25;
    for (let i = 0; i < n; i++) {
      const col = th.levels[Math.min(4, 1 + Math.floor((i * 4) / Math.max(n, 1)))];
      c.add(`<rect class="dr ${c.d(d0 + i * 0.08)}" x="${f(cx - 30)}" y="${base - (i + 1) * 20 + 4}" width="60" height="16" rx="3" fill="${col}"/>`);
    }
    c.text(cx, base - n * 20 - 6, fmt(v), { size: 20, weight: 700, anchor: 'middle', delay: d0 + n * 0.08 + 0.1 });
    c.text(cx, base + 26, lab, { size: 14, fill: th.muted, anchor: 'middle', delay: d0 });
  });
  return c;
}

function languages(th) {
  const c = new Card('languages', 630, 340, th, { T: 11, title: 'Languages, one square per percent' });
  const L = data.languages.filter((l) => l.size > 0), total = L.reduce((a, l) => a + l.size, 0) || 1;
  const top = L.slice(0, 4), other = total - top.reduce((a, l) => a + l.size, 0);
  const parts = top.map((l) => ({ name: l.name, size: l.size }));
  if (other > 0) parts.push({ name: 'Other', size: other });
  const cols = [th.levels[4], th.levels[3], th.levels[2], th.levels[1], th.muted];
  parts.forEach((p, i) => { p.color = p.name === 'Other' ? th.muted : cols[i]; p.q = (p.size / total) * 100; p.n = Math.floor(p.q); });
  let rem = 100 - parts.reduce((a, p) => a + p.n, 0);
  [...parts].sort((a, b) => b.q - b.n - (a.q - a.n)).forEach((p) => { if (rem > 0) { p.n++; rem--; } });
  c.text(28, 44, '$ tokei', { size: 16, fill: th.muted, delay: 0 });
  c.sample();
  let i = 0;
  parts.forEach((p) => { p.start = i * 0.025; for (let k = 0; k < p.n; k++, i++) c.sq(30 + (i % 10) * 25, 70 + Math.floor(i / 10) * 25, 21, p.color, { delay: 0.2 + i * 0.025, r: 3 }); });
  parts.forEach((p, k) => {
    const y = 98 + k * 38, dl = 0.3 + p.start;
    c.sq(340, y - 13, 16, p.color, { delay: dl, r: 3 });
    c.text(366, y, p.name, { size: 16, delay: dl });
    c.text(600, y, p.n + '%', { size: 16, weight: 700, anchor: 'end', delay: dl });
  });
  return c;
}

function streak(th) {
  const days = data.calendar.days, st = streaks(days);
  const c = new Card('streak', 1280, 290, th, { T: 13, title: 'Contribution streak' });
  c.text(40, 48, '$ git log --since="1 year ago"', { size: 16, fill: th.muted, delay: 0 });
  c.sample();
  const nz = days.map((d) => d.count).filter((v) => v > 0).sort((a, b) => a - b);
  const q = [0.25, 0.5, 0.75].map((p) => nz[Math.floor(p * (nz.length - 1))] ?? 1);
  const level = (v) => (v <= 0 ? 0 : v <= q[0] ? 1 : v <= q[1] ? 2 : v <= q[2] ? 3 : 4);
  const first = new Date(days[0].date + 'T00:00:00Z').getUTCDay(), pitch = 16, gx = 40, gy = 104;
  let lastMonth = -1;
  days.forEach((d, i) => {
    const col = Math.floor((i + first) / 7), row = (i + first) % 7, x = gx + col * pitch, y = gy + row * pitch;
    const dt = new Date(d.date + 'T00:00:00Z');
    if (row === 0 || i === 0) {
      const mo = dt.getUTCMonth();
      if (mo !== lastMonth && dt.getUTCDate() <= 7) { lastMonth = mo; c.text(x, 92, dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), { size: 11, fill: th.muted }); }
    }
    const base = th.levels[level(d.count)], pd = col * 0.04;
    if (i >= st.best.s && i <= st.best.e) {
      const k = i - st.best.s, step = Math.min(0.05, 2.6 / st.best.len);
      c.add(`<rect x="${x}" y="${y}" width="13" height="13" rx="3" fill="${th.levels[4]}" stroke="${th.text}" stroke-width="1.5" style="--b:${base};transform-box:fill-box;transform-origin:center;animation:pop ${c.T}s ease-out ${f(pd)}s infinite backwards,streak ${c.T}s ease ${f(2.8 + k * step)}s infinite backwards"/>`);
    } else c.sq(x, y, 13, base, { delay: pd, r: 3 });
  });
  // legend
  const ly = 252;
  c.text(40, ly + 10, 'Less', { size: 12, fill: th.muted });
  th.levels.forEach((col, i) => c.add(`<rect x="${80 + i * 18}" y="${ly}" width="13" height="13" rx="3" fill="${col}"/>`));
  c.text(176, ly + 10, 'More', { size: 12, fill: th.muted });
  c.add(`<rect x="250" y="${ly}" width="13" height="13" rx="3" fill="${th.levels[4]}" stroke="${th.text}" stroke-width="1.5"/>`);
  c.text(272, ly + 10, 'longest streak', { size: 12, fill: th.muted });
  // numbers
  const range = (s) => (s.len > 0 ? `${dfmt(days[s.s].date)} - ${dfmt(days[s.e].date)}` : 'No active streak');
  const blocks = [
    [fmt(data.calendar.total), 'Total contributions', `${dfmt(days[0].date)} - ${dfmt(days[days.length - 1].date)}`],
    [`${st.current.len} ${st.current.len === 1 ? 'day' : 'days'}`, 'Current streak', range(st.current)],
    [`${st.best.len} days`, 'Longest streak', range(st.best)],
  ];
  blocks.forEach(([n, l, dt], i) => {
    const y = 92 + i * 76, dl = 0.6 + i * 0.4;
    c.text(940, y, n, { size: 28, weight: 700, fill: i === 2 ? th.levels[3] : th.text, delay: dl });
    c.text(940, y + 22, l, { size: 14, delay: dl + 0.1 });
    c.text(940, y + 40, dt, { size: 12, fill: th.muted, delay: dl + 0.2 });
  });
  return c;
}

function projectsHead(th) {
  const c = new Card('projects-head', 1280, 84, th, { T: 12, title: 'Projects' });
  c.text(40, 52, '$ ls ~/projects', { size: 22, weight: 700, delay: 0 });
  c.text(1240, 52, `${cfg.projects.length} repositories`, { size: 15, fill: th.muted, anchor: 'end', delay: 0.4 });
  return c;
}

const LANGCOL = { JavaScript: '#F1E05A', Lua: '#5B7CFA', HTML: '#E34C26', Python: '#4B8BBE', Shell: '#89E051', TypeScript: '#3178C6', Go: '#00ADD8', Rust: '#DEA584' };
function project(th, i) {
  const pr = cfg.projects[i], c = new Card(`project-${i}`, 630, 210, th, { T: 11 + (i % 2), title: `${pr.name}: ${pr.description}` });
  c.text(28, 52, pr.name, { size: 21, weight: 700, fill: th.levels[3], delay: 0.1 });
  const R = rng(seedOf(pr.name));
  for (let k = 0; k < 5; k++) c.sq(630 - 28 - (4 - k) * 14, 34, 10, th.levels[Math.floor(R() * 5)], { delay: 0.2 + k * 0.1, r: 2 });
  wrap(pr.description, 62).slice(0, 3).forEach((ln, k) => c.text(28, 90 + k * 24, ln, { size: 14.5, fill: th.muted, delay: 0.3 + k * 0.15 }));
  c.sq(28, 150, 12, LANGCOL[pr.language] || th.levels[3], { delay: 0.8, r: 3 });
  c.text(48, 161, pr.language, { size: 14, delay: 0.8 });
  let x = 28;
  (pr.tags || []).forEach((t, k) => {
    const w = (t.length + 1) * 12 * 0.6 + 20;
    c.add(`<rect class="p ${c.d(1 + k * 0.15)}" x="${f(x)}" y="172" width="${f(w)}" height="24" rx="6" fill="${th.levels[0]}" stroke="${th.border}"/>`);
    c.text(x + 10, 188, '#' + t, { size: 12, fill: th.muted, delay: 1.05 + k * 0.15 });
    x += w + 8;
  });
  return c;
}

function links(th, i) {
  const l = cfg.links[i], c = new Card(`link-${i}`, 300, 84, th, { T: 11 + (i % 3), title: `${l.label}: ${l.handle}` });
  c.add(`<g class="p ${c.d(0.2 + i * 0.1)}">${icon(l.icon, 24, 26, 32, th.levels[3])}</g>`);
  c.text(74, 38, l.label, { size: 18, weight: 700, delay: 0.3 + i * 0.1 });
  c.text(74, 60, l.handle, { size: 12, fill: th.muted, delay: 0.45 + i * 0.1 });
  for (let k = 0; k < 3; k++) c.sq(300 - 24 - (2 - k) * 12, 22, 8, th.levels[k + 1], { delay: 0.5 + k * 0.1 + i * 0.1 });
  return c;
}

function footer(th) {
  const c = new Card('footer', 1280, 170, th, { T: 11, title: 'git push origin main: Everything up-to-date' });
  c.typed(40, 56, '$ git push origin main', { size: 22, fill: th.text, delay: 0.2, step: 0.06 });
  const n = 50;
  for (let i = 0; i < n; i++) c.sq(40 + i * 24, 86, 18, th.levels[i >= n - 3 ? 4 : 3], { delay: 1.8 + i * 0.04, r: 3 });
  c.sq(40, 128, 14, th.levels[3], { delay: 3.9, r: 3 });
  c.text(64, 141, 'Everything up-to-date', { size: 20, weight: 700, delay: 4.0 });
  return c;
}

/* ---------- layout (shared by README and the preview) ---------- */
const alt = {
  header: `${cfg.name}: ${cfg.role}, ${cfg.location}. Photo and name drawn as a grid of squares.`,
  about: 'About me, written as a git log graph.',
  stack: `Tech stack: ${cfg.stack.join(', ')}.`,
  stats: 'GitHub stats: commits, pull requests, issues, stars and repositories as stacked towers.',
  languages: 'Most used languages as a 10 by 10 grid of squares.',
  streak: 'Contribution graph for the last year, with total contributions, current streak and longest streak.',
  'projects-head': 'Projects',
  footer: 'git push origin main. Everything up-to-date.',
};
cfg.projects.forEach((p, i) => (alt[`project-${i}`] = `${p.name}: ${p.description}. ${p.language}.`));
cfg.links.forEach((l, i) => (alt[`link-${i}`] = `${l.label}: ${l.handle}`));
const link = {};
cfg.projects.forEach((p, i) => (link[`project-${i}`] = p.url));
cfg.links.forEach((l, i) => (link[`link-${i}`] = l.url));
const idx = (n, k) => Array.from({ length: n }, (_, i) => `${k}-${i}`);
const ROWS = [
  [['header', '100%']], [['about', '100%']], [['stack', '100%']],
  [['stats', '49%'], ['languages', '49%']], [['streak', '100%']], [['projects-head', '100%']],
  ...Array.from({ length: Math.ceil(cfg.projects.length / 2) }, (_, r) => idx(cfg.projects.length, 'project').slice(r * 2, r * 2 + 2).map((n) => [n, '49%'])),
  [...idx(cfg.links.length, 'link').map((n) => [n, '23%'])], [['footer', '100%']],
];
function markup(mode) {
  return ROWS.map((row) => {
    const imgs = row.map(([n, w]) => {
      const base = `profile/cards/${n}`;
      let im;
      if (mode === 'readme') im = `<picture><source media="(prefers-color-scheme: dark)" srcset="${base}-dark.svg"><img src="${base}-light.svg" alt="${esc(alt[n])}" width="${w}"></picture>`;
      else im = `<img src="${mode.prefix}${n}-${mode.theme}.svg" alt="${esc(alt[n])}" style="width:${w}">`;
      return link[n] ? `<a href="${esc(link[n])}">${im}</a>` : im;
    });
    return `<p align="center">\n  ${imgs.join('\n  ')}\n</p>`;
  }).join('\n\n');
}

/* ---------- build everything ---------- */
const builders = {
  header, about, stack, stats, languages, streak, 'projects-head': projectsHead, footer,
  ...Object.fromEntries(cfg.projects.map((_, i) => [`project-${i}`, (th) => project(th, i)])),
  ...Object.fromEntries(cfg.links.map((_, i) => [`link-${i}`, (th) => links(th, i)])),
};
let count = 0;
for (const [, fn] of Object.entries(builders)) for (const k of ['light', 'dark']) { await fn(TH[k]).write(); count++; }
console.log(`Wrote ${count} SVG cards to profile/cards/`);

fs.writeFileSync(P('README.md'), `<!-- Generated by profile/render.mjs. Edit profile/config.json instead. -->\n${markup('readme')}\n`);

const panel = (theme, bgc) => `<section style="background:${bgc};border:1px solid ${theme === 'light' ? '#d0d7de' : '#30363d'};border-radius:8px;padding:32px;width:830px;box-sizing:content-box;color:${theme === 'light' ? '#1f2328' : '#e6edf3'}"><h2 style="margin:0 0 16px;font:600 14px system-ui">${theme} mode (830px, GitHub README width)</h2>${markup({ prefix: 'cards/', theme })}</section>`;
fs.writeFileSync(P('profile/preview.html'), `<!doctype html><meta charset="utf-8"><title>Profile cards preview</title><style>body{margin:0;padding:24px;display:flex;flex-direction:column;gap:24px;align-items:center;background:#6e7781}p{margin:0 0 16px}img{vertical-align:top}</style>${panel('light', '#ffffff')}${panel('dark', '#0d1117')}`);
console.log('Wrote README.md and profile/preview.html');
