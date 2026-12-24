// A 1 m walkability grid of the island and A* over it, for the bots.
import { HALF, SIZE } from '../shared/world.js';
const N = SIZE, idx = (x, z) => (Math.round(z) + HALF) * N + Math.round(x) + HALF;

export function buildNav(world) {
  const open = new Uint8Array(N * N);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const x = i - HALF, z = j - HALF, t = world.height(x, z);
    if (t < -.7) continue;
    let g = t, ok = true;
    world.around(x, z, .5, b => { if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 < t + .7) g = Math.max(g, b.y1); });
    world.around(x, z, .5, b => {
      if (b.y0 > g + 1.8 || b.y1 < g + .5) return;
      if (Math.hypot(x - Math.max(b.x0, Math.min(b.x1, x)), z - Math.max(b.z0, Math.min(b.z1, z))) < .4) ok = false;
    }, c => { if (c.y1 > g + .5 && Math.hypot(x - c.x, z - c.z) < c.r + .42) ok = false; });
    if (ok) open[j * N + i] = 1;
  }
  const G = new Float32Array(N * N), from = new Int32Array(N * N), stamp = new Int32Array(N * N), done = new Int32Array(N * N);
  let run = 0;
  const DIRS = [1, -1, N, -N, N + 1, N - 1, -N + 1, -N - 1];
  const nearest = (x, z) => {
    for (let r = 0; r < 7; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const k = idx(x + i, z + j); if (open[k]) return k;
    }
    return -1;
  };
  const line = (a, b) => {
    const ax = a % N, az = a / N | 0, bx = b % N, bz = b / N | 0, n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2;
    for (let i = 1; i < n; i++) {
      const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
      if (!open[Math.floor(z) * N + Math.floor(x)] || !open[Math.ceil(z) * N + Math.ceil(x)] || !open[Math.floor(z) * N + Math.ceil(x)] || !open[Math.ceil(z) * N + Math.floor(x)]) return false;
    }
    return true;
  };
  // Returns a list of {x, z} corners, or null when there is no way.
  const path = (x0, z0, x1, z1, limit = 60000) => {
    const s = nearest(x0, z0), e = nearest(x1, z1);
    if (s < 0 || e < 0) return null;
    run++;
    const ex = e % N, ez = e / N | 0, heap = [], F = [];
    const h = k => { const a = Math.abs(k % N - ex), b = Math.abs((k / N | 0) - ez); return (a + b - .586 * Math.min(a, b)) * 1.02; };
    const push = (k, f) => { let i = heap.push(k) - 1; F.push(f); while (i) { const p = i - 1 >> 1; if (F[p] <= F[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; [F[p], F[i]] = [F[i], F[p]]; i = p; } };
    const pop = () => {
      const k = heap[0], lk = heap.pop(), lf = F.pop();
      if (heap.length) { heap[0] = lk; F[0] = lf; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (F[c + 1] < F[c]) c++; if (F[i] <= F[c]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; [F[c], F[i]] = [F[i], F[c]]; i = c; } }
      return k;
    };
    G[s] = 0; from[s] = -1; stamp[s] = run; push(s, h(s));
    let found = false;
    while (heap.length && limit-- > 0) {
      const k = pop();
      if (done[k] === run) continue;
      done[k] = run;
      if (k === e) { found = true; break; }
      for (let d = 0; d < 8; d++) {
        const n = k + DIRS[d];
        if (!open[n]) continue;
        if (d > 3) { const dx = (n % N) - (k % N), dz = n - k - dx; if (!open[k + dx] || !open[k + dz]) continue; }
        const g = G[k] + (d > 3 ? 1.414 : 1);
        if (stamp[n] === run && G[n] <= g) continue;
        stamp[n] = run; G[n] = g; from[n] = k; push(n, g + h(n));
      }
    }
    if (!found) return null;
    const full = []; for (let k = e; k !== -1; k = from[k]) full.push(k);
    full.reverse();
    const out = []; let a = 0;
    while (a < full.length - 1) {
      let b = Math.min(full.length - 1, a + 40);
      while (b > a + 1 && !line(full[a], full[b])) b = a + Math.max(1, (b - a) >> 1);
      out.push({ x: full[b] % N - HALF, z: (full[b] / N | 0) - HALF }); a = b;
    }
    return out;
  };
  return { path, isOpen: (x, z) => !!open[idx(x, z)], open };
}
