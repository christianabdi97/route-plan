const R = 6371.0088;
const rad = (d) => (d * Math.PI) / 180;

export function haversineKm(a, b) {
  const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const cumCache = new WeakMap();
export function cumulativeKm(line) {
  let c = cumCache.get(line);
  if (c) return c;
  c = new Float64Array(line.length);
  for (let i = 1; i < line.length; i++) c[i] = c[i - 1] + haversineKm(line[i - 1], line[i]);
  cumCache.set(line, c);
  return c;
}

// Nearest distance from pt to polyline, and haversine-based distance along the line to that point.
export function pointToPolylineKm(pt, line) {
  const cum = cumulativeKm(line);
  const kx = R * Math.cos(rad(pt[1])) * (Math.PI / 180), ky = R * (Math.PI / 180);
  let best = Infinity, bestAlong = 0, bestSeg = 0, bestSigned = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = (line[i][0] - pt[0]) * kx, ay = (line[i][1] - pt[1]) * ky;
    const bx = (line[i + 1][0] - pt[0]) * kx, by = (line[i + 1][1] - pt[1]) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx, py = ay + t * dy;
    const d = Math.hypot(px, py);
    if (d < best) {
      best = d; bestAlong = cum[i] + t * (cum[i + 1] - cum[i]); bestSeg = i;
      // point relative to segment start is (-ax,-ay); cross > 0 means the point is LEFT of travel
      const sl = Math.sqrt(len2);
      bestSigned = sl ? (dx * -ay - dy * -ax) / sl : 0;
    }
  }
  return { distKm: best, alongKm: bestAlong, seg: bestSeg, signedKm: bestSigned };
}

// Douglas-Peucker (iterative). Keeps extra coordinates (elevation).
export function simplify(line, tolKm) {
  const n = line.length;
  if (n < 3) return line.slice();
  const lat0 = line[0][1];
  const kx = R * Math.cos(rad(lat0)) * (Math.PI / 180), ky = R * (Math.PI / 180);
  const X = line.map((p) => p[0] * kx), Y = line.map((p) => p[1] * ky);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = -1, idx = -1;
    const dx = X[e] - X[s], dy = Y[e] - Y[s], len2 = dx * dx + dy * dy;
    for (let i = s + 1; i < e; i++) {
      let t = len2 ? ((X[i] - X[s]) * dx + (Y[i] - Y[s]) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(X[i] - (X[s] + t * dx), Y[i] - (Y[s] + t * dy));
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tolKm) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return line.filter((_, i) => keep[i]);
}
