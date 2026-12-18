// Deny Everything: a cat caught sitting on the keyboard, one paw still
// planted on a glowing key, the other raised in a "wasn't me" wave, while
// the monitor behind it glows with the gibberish it just typed.
// Original caption-free scene drawn pixel by pixel, no dependencies.
// Output: deterministic 1024x1024 PNG at /output/entry.png
// (or $OUTPUT_DIR/entry.png), rendered at 2x and box-downsampled.

import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const S = 2;
const W = 1024 * S;
const H = 1024 * S;
const px = new Uint8ClampedArray(W * H * 3);

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function set(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function blend(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = px[i] * (1 - a) + c[0] * a;
  px[i + 1] = px[i + 1] * (1 - a) + c[1] * a;
  px[i + 2] = px[i + 2] * (1 - a) + c[2] * a;
}

// Fill supersampled pixels whose centre (1024-space) passes `inside`.
function fill(x0: number, y0: number, x1: number, y1: number,
              c: RGB, inside: (x: number, y: number) => boolean, alpha = 1): void {
  const ix0 = Math.max(0, Math.floor(x0 * S));
  const iy0 = Math.max(0, Math.floor(y0 * S));
  const ix1 = Math.min(W - 1, Math.ceil(x1 * S));
  const iy1 = Math.min(H - 1, Math.ceil(y1 * S));
  for (let y = iy0; y <= iy1; y++)
    for (let x = ix0; x <= ix1; x++)
      if (inside((x + 0.5) / S, (y + 0.5) / S)) {
        if (alpha >= 1) set(x, y, c); else blend(x, y, c, alpha);
      }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, rot = 0, alpha = 1): void {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const r = Math.max(rx, ry) + 2;
  fill(cx - r, cy - r, cx + r, cy + r, c, (x, y) => {
    const dx = x - cx, dy = y - cy;
    const u = (dx * cos + dy * sin) / rx;
    const v = (-dx * sin + dy * cos) / ry;
    return u * u + v * v <= 1;
  }, alpha);
}
const circle = (cx: number, cy: number, r: number, c: RGB, alpha = 1) =>
  ellipse(cx, cy, r, r, c, 0, alpha);

// Ellipse with a dark cartoon outline.
function blob(cx: number, cy: number, rx: number, ry: number, c: RGB, rot = 0, ow = 7): void {
  ellipse(cx, cy, rx + ow, ry + ow, INK, rot);
  ellipse(cx, cy, rx, ry, c, rot);
}

function rrect(x0: number, y0: number, x1: number, y1: number, rad: number, c: RGB, alpha = 1): void {
  fill(x0, y0, x1, y1, c, (x, y) => {
    const qx = Math.max(x0 + rad - x, 0, x - (x1 - rad));
    const qy = Math.max(y0 + rad - y, 0, y - (y1 - rad));
    return qx * qx + qy * qy <= rad * rad;
  }, alpha);
}

function poly(pts: [number, number][], c: RGB, alpha = 1): void {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  fill(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), c, (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
        inside = !inside;
    }
    return inside;
  }, alpha);
}

// Thick rounded line segment.
function capsule(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB, alpha = 1): void {
  const dx = x1 - x0, dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  fill(Math.min(x0, x1) - w, Math.min(y0, y1) - w,
       Math.max(x0, x1) + w, Math.max(y0, y1) + w, c, (x, y) => {
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / len2));
    const ex = x - (x0 + dx * t), ey = y - (y0 + dy * t);
    return ex * ex + ey * ey <= w * w;
  }, alpha);
}

// Arc stroke (angles in radians, 0 = +x, growing clockwise in screen space).
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: RGB, alpha = 1): void {
  fill(cx - r - w, cy - r - w, cx + r + w, cy + r + w, c, (x, y) => {
    const dx = x - cx, dy = y - cy;
    const d = Math.hypot(dx, dy);
    if (Math.abs(d - r) > w) return false;
    let a = Math.atan2(dy, dx);
    let lo = a0, hi = a1;
    while (a < lo) a += Math.PI * 2;
    while (hi < lo) hi += Math.PI * 2;
    return a >= lo && a <= hi;
  }, alpha);
}

// Rotated rounded rectangle (for flying / stuck keycaps).
function keycap(cx: number, cy: number, w: number, h: number, rot: number, c: RGB): void {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const r = Math.hypot(w, h) / 2 + 8;
  const draw = (ww: number, hh: number, col: RGB) =>
    fill(cx - r, cy - r, cx + r, cy + r, col, (x, y) => {
      const dx = x - cx, dy = y - cy;
      const u = Math.abs(dx * cos + dy * sin);
      const v = Math.abs(-dx * sin + dy * cos);
      const qx = Math.max(u - (ww / 2 - 12), 0);
      const qy = Math.max(v - (hh / 2 - 12), 0);
      return qx * qx + qy * qy <= 144 && u <= ww / 2 && v <= hh / 2;
    });
  draw(w + 14, h + 14, INK);
  draw(w, h, c);
  // lighter top face
  fill(cx - r, cy - r, cx + r, cy + r, mix(c, WHITE, 0.35), (x, y) => {
    const dx = x - cx, dy = y - cy;
    const u = Math.abs(dx * cos + dy * sin);
    const v = -dx * sin + dy * cos;
    return u <= w / 2 - 10 && v >= -h / 2 + 8 && v <= -h / 2 + 22;
  });
}

function sparkle(cx: number, cy: number, r: number, c: RGB): void {
  poly([[cx, cy - r], [cx + r * 0.28, cy - r * 0.28], [cx + r, cy],
        [cx + r * 0.28, cy + r * 0.28], [cx, cy + r],
        [cx - r * 0.28, cy + r * 0.28], [cx - r, cy],
        [cx - r * 0.28, cy - r * 0.28]], c);
}

// ---- palette ----
const INK = rgb("#1d1626");
const WHITE = rgb("#ffffff");
const ORANGE = rgb("#f79c3d");
const ORANGE_D = rgb("#d9741f");
const STRIPE = rgb("#c25e14");
const CREAM = rgb("#fff1d6");
const PINK = rgb("#ff8fab");
const PINK_D = rgb("#e85d84");

// ---- 5x7 pixel glyphs for the typed gibberish ----
const GLYPH: Record<string, string[]> = {
  a: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  s: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  d: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  f: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  g: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  h: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  j: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  k: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  l: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  w: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."],
  e: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  r: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  t: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  u: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  i: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  o: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  p: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  x: ["#...#", ".#.#.", "..#..", "..#..", "..#..", ".#.#.", "#...#"],
  c: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  v: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  b: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  n: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  m: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  ";": ["..#..", "..#..", ".....", ".....", "..#..", "..#..", ".#..."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};
function gibberish(text: string, x: number, y: number, cell: number, c: RGB): void {
  let cx = x;
  for (const ch of text) {
    const g = GLYPH[ch] ?? GLYPH["?"];
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 5; col++)
        if (g[r][col] === "#")
          rrect(cx + col * cell, y + r * cell,
                cx + (col + 1) * cell - 0.4, y + (r + 1) * cell - 0.4, cell * 0.18, c);
    cx += cell * 6.4;
  }
}

// ================= scene =================

// Room: deep blue-violet gradient.
for (let y = 0; y < 1024; y += 4) {
  const t = y / 1024;
  rrect(0, y, 1024, y + 5, 0, mix(rgb("#232a4d"), rgb("#141a33"), t));
}
// Caught-in-the-act spotlight cone from top right.
poly([[1024, 0], [760, 0], [330, 1024], [1024, 1024]], rgb("#ffe9a8"), 0.10);
poly([[1024, 0], [860, 0], [520, 1024], [1024, 1024]], rgb("#ffe9a8"), 0.08);

// ---- monitor ----
rrect(58, 48, 966, 560, 34, INK);
rrect(70, 60, 954, 548, 26, rgb("#232733"));
// glowing screen
for (let y = 88; y < 520; y += 4) {
  const t = (y - 88) / 432;
  rrect(98, y, 926, y + 5, 0, mix(rgb("#0d4250"), rgb("#07222e"), t));
}
rrect(98, 88, 926, 520, 14, rgb("#37e0c8"), 0.0); // keep edges crisp (no-op guard)
// screen top bar with three dots
rrect(98, 88, 926, 122, 0, rgb("#0a303c"));
circle(126, 105, 9, rgb("#ff6b6b"));
circle(156, 105, 9, rgb("#ffd93d"));
circle(186, 105, 9, rgb("#6bcb77"));
// gibberish the cat typed: bright rows, denser where the cat is not
const GLOW = rgb("#8ff7d2");
const GLOW2 = rgb("#ffe066");
gibberish("asdfghjkl;qwe", 120, 136, 6.4, GLOW);
gibberish("zxcvbnm asdf", 120, 196, 6.4, GLOW2);
gibberish("qwerty asdfg", 120, 256, 6.4, GLOW);
// side columns peeking past the cat's head
gibberish("asdf", 124, 330, 6.0, GLOW);
gibberish("zxcv", 124, 392, 6.0, GLOW2);
gibberish("qwer", 124, 454, 6.0, GLOW);
gibberish("asdf", 776, 300, 6.0, GLOW);
gibberish("jkl;", 776, 352, 6.0, GLOW2);
gibberish("zxcv", 776, 404, 6.0, GLOW);
gibberish("poiuy", 760, 456, 6.0, GLOW2);
// blinking cursor block
rrect(892, 456, 920, 492, 3, GLOW);
// monitor neck + foot (mostly behind the cat)
rrect(468, 548, 556, 640, 8, rgb("#232733"));
rrect(380, 628, 644, 656, 12, rgb("#232733"));

// ---- desk ----
rrect(0, 742, 1024, 1024, 0, rgb("#7a4a2b"));
rrect(0, 742, 1024, 766, 0, rgb("#96603a"));
for (let i = 0; i < 5; i++)
  capsule(30, 800 + i * 52, 994, 786 + i * 52, 3, rgb("#653c22"), 0.55);

// ---- keyboard (foreground trapezoid) ----
poly([[118, 706], [906, 706], [986, 1024], [38, 1024]], INK);
poly([[132, 718], [892, 718], [968, 1012], [56, 1012]], rgb("#2c3040"));
// key rows in perspective
const rows: { y: number; h: number; n: number }[] = [
  { y: 734, h: 44, n: 13 },
  { y: 790, h: 52, n: 12 },
  { y: 854, h: 60, n: 11 },
  { y: 926, h: 68, n: 9 },
];
const keyCols = [rgb("#efe9da"), rgb("#e6dfcd"), rgb("#efe9da"), rgb("#dfe7ee")];
rows.forEach((row, ri) => {
  const t = (row.y - 718) / 294;
  const xL = 150 - 74 * t, xR = 874 + 74 * t;
  const kw = (xR - xL) / row.n;
  for (let i = 0; i < row.n; i++) {
    const x0 = xL + i * kw + 5;
    const x1 = xL + (i + 1) * kw - 5;
    // spacebar gap in the front row
    if (ri === 3 && i >= 3 && i <= 5) continue;
    const accent = (ri === 0 && i === 0) || (ri === 1 && i === 11) || (ri === 2 && i === 0);
    rrect(x0, row.y, x1, row.y + row.h, 9, accent ? rgb("#ff8fab") : keyCols[(i + ri) % 4]);
    rrect(x0 + 4, row.y + 4, x1 - 4, row.y + 14, 5, WHITE, 0.35);
    circle((x0 + x1) / 2, row.y + row.h / 2 + 6, 5, INK, 0.4);
  }
});
// spacebar
rrect(330, 926, 694, 994, 12, rgb("#efe9da"));
rrect(338, 932, 686, 946, 6, WHITE, 0.35);
// the key the planted paw is mashing: glowing, sunken
ellipse(724, 902, 104, 52, rgb("#ffd93d"), 0, 0.6);
rrect(640, 842, 836, 932, 14, rgb("#ff5757"));
rrect(652, 852, 824, 874, 7, rgb("#ff9e9e"));

// ---- tail, curling up the right side, tip flicking ----
const tailPts: [number, number][] = [
  [700, 830], [800, 850], [872, 800], [892, 700], [862, 600], [806, 540],
];
for (let i = 0; i < tailPts.length - 1; i++)
  capsule(tailPts[i][0], tailPts[i][1], tailPts[i + 1][0], tailPts[i + 1][1], 36, INK);
for (let i = 0; i < tailPts.length - 1; i++)
  capsule(tailPts[i][0], tailPts[i][1], tailPts[i + 1][0], tailPts[i + 1][1], 28, ORANGE);
capsule(838, 566, 806, 540, 28, CREAM); // cream tip
arc(878, 756, 30, -0.4, 1.2, 9, STRIPE); // tail stripes
arc(884, 660, 30, -0.2, 1.4, 9, STRIPE);

// ---- cat body sitting squarely on the keys ----
blob(512, 700, 226, 206, ORANGE, 0, 8);
ellipse(512, 752, 140, 144, CREAM); // belly
// haunches + hind paws splayed on the keyboard
blob(322, 812, 108, 92, ORANGE, 0.25, 7);
blob(702, 812, 108, 92, ORANGE, -0.25, 7);
blob(268, 902, 86, 46, CREAM, 0.12, 7);
// toe lines on hind paws
for (const sx of [-1])
  for (let i = -1; i <= 1; i++)
    capsule(512 + sx * 244 + i * 34, 884, 512 + sx * 244 + i * 36, 912, 4, INK, 0.55);

// ---- planted right paw, still mashing the glowing key ----
capsule(624, 668, 706, 838, 54, INK);
capsule(624, 668, 706, 838, 45, ORANGE);
capsule(640, 764, 712, 742, 13, STRIPE);
blob(716, 872, 74, 48, CREAM, -0.08, 7);
for (let i = -1; i <= 1; i++)
  capsule(716 + i * 36, 850, 716 + i * 38, 884, 4, INK, 0.55);
// impact ticks around the mashed key
for (const a of [-2.6, -2.0, -1.2, -0.5, 0.15]) {
  const x0 = 724 + Math.cos(a) * 104, y0 = 886 + Math.sin(a) * 62;
  const x1 = 724 + Math.cos(a) * 140, y1 = 886 + Math.sin(a) * 86;
  capsule(x0, y0, x1, y1, 7, rgb("#ffd93d"));
}

// ---- head: huge, tilted, caught ----
const HX = 500, HY = 428;
// ears (left one folded flat in embarrassment)
poly([[HX - 218, HY - 128], [HX - 252, HY - 268], [HX - 96, HY - 196]], INK);
poly([[HX - 210, HY - 136], [HX - 238, HY - 248], [HX - 108, HY - 190]], ORANGE);
poly([[HX - 196, HY - 156], [HX - 212, HY - 218], [HX - 140, HY - 182]], PINK);
poly([[HX + 108, HY - 196], [HX + 236, HY - 282], [HX + 226, HY - 118]], INK);
poly([[HX + 116, HY - 188], [HX + 222, HY - 260], [HX + 214, HY - 130]], ORANGE);
poly([[HX + 140, HY - 182], [HX + 206, HY - 230], [HX + 200, HY - 150]], PINK);

blob(HX, HY, 256, 222, ORANGE, -0.03, 8);
// cheek fluff
blob(HX - 232, HY + 96, 62, 78, ORANGE, 0.4, 6);
blob(HX + 232, HY + 96, 62, 78, ORANGE, -0.4, 6);
ellipse(HX, HY, 248, 214, ORANGE, -0.03);
// forehead stripes
for (const [dx, len] of [[-96, 62], [-34, 78], [34, 78], [96, 62]] as [number, number][])
  capsule(HX + dx, HY - 206, HX + dx * 0.92, HY - 206 + len, 13, STRIPE);
// cheek stripes
for (const sx of [-1, 1]) {
  capsule(HX + sx * 238, HY + 6, HX + sx * 188, HY + 22, 11, STRIPE);
  capsule(HX + sx * 232, HY + 58, HX + sx * 184, HY + 66, 11, STRIPE);
}
// muzzle
ellipse(HX, HY + 118, 132, 88, CREAM);
// blush
ellipse(HX - 168, HY + 92, 44, 26, PINK, 0, 0.65);
ellipse(HX + 168, HY + 92, 44, 26, PINK, 0, 0.65);

// innocent eyes: huge, glossy, looking hard away to the left
for (const sx of [-1, 1]) {
  const ex = HX + sx * 104, ey = HY - 6;
  blob(ex, ey, 64, 80, WHITE, 0, 6);
  circle(ex - 30, ey - 22, 30, INK);           // pupil darted up-left
  circle(ex - 41, ey - 34, 11, WHITE);          // big highlight
  circle(ex - 18, ey - 8, 5, WHITE);
  // raised worried brow
  arc(ex, ey - 62, 58, Math.PI * 1.12, Math.PI * 1.72, 9, INK);
}
// nose + tiny denying "o" mouth, off to one side
poly([[HX - 26, HY + 82], [HX + 26, HY + 82], [HX, HY + 112]], PINK_D);
capsule(HX, HY + 112, HX, HY + 126, 5, INK);
blob(HX + 34, HY + 142, 17, 21, rgb("#7c2d3e"), 0, 5);
ellipse(HX + 34, HY + 150, 10, 9, PINK);
// whiskers, splayed in alarm
for (const sx of [-1, 1])
  for (const [dy, tilt] of [[86, -26], [112, 2], [138, 30]] as [number, number][])
    capsule(HX + sx * 118, HY + dy, HX + sx * 292, HY + dy + tilt, 5, WHITE, 0.9);

// ---- raised left paw: the denial wave, beans to camera (drawn over cheek) ----
capsule(396, 668, 232, 548, 52, INK);
capsule(396, 668, 232, 548, 43, ORANGE);
capsule(276, 566, 322, 630, 13, STRIPE);
blob(196, 492, 76, 88, CREAM, -0.22, 7);
// toe beans
ellipse(198, 520, 35, 28, PINK, -0.2);
for (const [bx, by] of [[152, 458], [190, 440], [228, 452], [250, 486]] as [number, number][])
  ellipse(bx, by, 15, 19, PINK, 0.2);
// wave motion arcs
arc(196, 492, 122, Math.PI * 0.92, Math.PI * 1.48, 9, rgb("#ffe066"));
arc(196, 492, 156, Math.PI * 0.98, Math.PI * 1.42, 9, rgb("#ffe066"), 0.7);

// sweat drop of the guilty
poly([[HX + 268, HY - 168], [HX + 238, HY - 96], [HX + 298, HY - 96]], rgb("#7dd8f7"));
circle(HX + 268, HY - 100, 30, rgb("#7dd8f7"));
circle(HX + 256, HY - 112, 9, WHITE, 0.85);

// keycap stuck to the forehead: evidence it cannot deny
keycap(HX + 128, HY - 168, 86, 76, 0.38, rgb("#efe9da"));
gibberish("x", HX + 112, HY - 186, 4.6, rgb("#e85d84"));

// flying keycaps popped off the board
keycap(150, 668, 74, 66, -0.5, rgb("#efe9da"));
keycap(938, 612, 66, 58, 0.55, rgb("#dfe7ee"));
keycap(806, 724, 60, 54, -0.9, rgb("#ffd93d"));
arc(150, 700, 58, Math.PI * 0.15, Math.PI * 0.75, 6, WHITE, 0.55);
arc(938, 644, 50, Math.PI * 0.25, Math.PI * 0.85, 6, WHITE, 0.55);

// sparkles of screen-glow magic
sparkle(120, 300, 20, rgb("#8ff7d2"));
sparkle(912, 252, 24, rgb("#ffe066"));
sparkle(880, 452, 16, rgb("#8ff7d2"));
sparkle(104, 560, 15, rgb("#ffe066"));

// ================= PNG encode (downsample 2x -> 1024) =================
const OW = 1024, OH = 1024;
const raw = Buffer.alloc(OH * (1 + OW * 3));
for (let y = 0; y < OH; y++) {
  const rowOff = y * (1 + OW * 3);
  raw[rowOff] = 0;
  for (let x = 0; x < OW; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < S; dy++)
      for (let dx = 0; dx < S; dx++) {
        const i = ((y * S + dy) * W + x * S + dx) * 3;
        r += px[i]; g += px[i + 1]; b += px[i + 2];
      }
    const o = rowOff + 1 + x * 3, n = S * S;
    raw[o] = Math.round(r / n);
    raw[o + 1] = Math.round(g / n);
    raw[o + 2] = Math.round(b / n);
  }
}
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(OW, 0);
ihdr.writeUInt32BE(OH, 4);
ihdr[8] = 8;  // bit depth
ihdr[9] = 2;  // truecolor
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const outDir = process.env.OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/entry.png`, png);
console.log(`wrote ${outDir}/entry.png (${png.length} bytes, ${OW}x${OH})`);
