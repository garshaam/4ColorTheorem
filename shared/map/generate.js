import { mulberry32, hashSeed } from '../rng.js';
import { rasterizeWorld } from './world.js';
import { rasterizeRandomLand } from './randomLand.js';
import { neighborsFromBorders } from './adjacency.js';

const WIDTH = 720;
const HEIGHT = 360;
const TARGET = 250;

export function generateMap({ seed = 1, mapType = 'random' } = {}) {
  const numericSeed = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  const rng = mulberry32(numericSeed || 1);
  const land =
    mapType === 'world' ? rasterizeWorld(WIDTH, HEIGHT) : rasterizeRandomLand(WIDTH, HEIGHT, rng);

  let seeds = placeSeeds(land, WIDTH, HEIGHT, TARGET, rng);
  let owners = assignOwners(land, WIDTH, HEIGHT, seeds);
  for (let i = 0; i < 2; i++) {
    seeds = relaxSeeds(owners, WIDTH, HEIGHT, seeds);
    owners = assignOwners(land, WIDTH, HEIGHT, seeds);
  }

  owners = keepConnected(owners, WIDTH, HEIGHT, seeds.length);
  let compacted = compactOwners(owners);
  owners = compacted.owners;
  let territoryCount = compacted.count;

  ({ owners, count: territoryCount } = mergeTiny(owners, WIDTH, HEIGHT, territoryCount));
  ({ owners, territoryCount } = fitCount(owners, WIDTH, HEIGHT, territoryCount, rng));
  ({ owners, count: territoryCount } = compactOwners(owners));

  const borders = extractBorders(owners, WIDTH, HEIGHT, rng);
  const territories = buildTerritories(owners, WIDTH, HEIGHT, territoryCount, borders);
  const neighbors = neighborsFromBorders(borders, territoryCount);

  return {
    seed: numericSeed,
    mapType,
    width: WIDTH,
    height: HEIGHT,
    territories,
    borders,
    neighbors,
  };
}

function landCells(land) {
  const cells = [];
  for (let i = 0; i < land.length; i++) if (land[i]) cells.push(i);
  return cells;
}

function placeSeeds(land, width, height, target, rng) {
  const cells = landCells(land);
  if (!cells.length) {
    return [{ x: width / 2, y: height / 2 }];
  }
  const seeds = [];
  const minDist = Math.sqrt(cells.length / target) * 0.72;
  let guard = 0;
  while (seeds.length < target && guard < target * 80) {
    guard += 1;
    const cell = cells[Math.floor(rng() * cells.length)];
    const x = (cell % width) + 0.5;
    const y = ((cell / width) | 0) + 0.5;
    if (seeds.every((seed) => (seed.x - x) ** 2 + (seed.y - y) ** 2 >= minDist ** 2)) {
      seeds.push({ x, y });
    }
  }
  while (seeds.length < target) {
    const cell = cells[Math.floor(rng() * cells.length)];
    seeds.push({ x: (cell % width) + 0.5, y: ((cell / width) | 0) + 0.5 });
  }
  return seeds;
}

function assignOwners(land, width, height, seeds) {
  const owners = new Int16Array(width * height).fill(-1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!land[i]) continue;
      let best = 0;
      let bestD = Infinity;
      const px = x + 0.5;
      const py = y + 0.5;
      for (let s = 0; s < seeds.length; s++) {
        const dx = seeds[s].x - px;
        const dy = seeds[s].y - py;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      owners[i] = best;
    }
  }
  return owners;
}

function relaxSeeds(owners, width, height, seeds) {
  const acc = seeds.map(() => ({ x: 0, y: 0, n: 0 }));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = owners[y * width + x];
      if (id < 0) continue;
      acc[id].x += x + 0.5;
      acc[id].y += y + 0.5;
      acc[id].n += 1;
    }
  }
  return seeds.map((seed, i) => {
    if (!acc[i].n) return seed;
    return { x: acc[i].x / acc[i].n, y: acc[i].y / acc[i].n };
  });
}

function keepConnected(owners, width, height, count) {
  const next = owners.slice();
  for (let id = 0; id < count; id++) {
    const components = [];
    const seen = new Uint8Array(owners.length);
    for (let i = 0; i < owners.length; i++) {
      if (owners[i] !== id || seen[i]) continue;
      const cells = [];
      const stack = [i];
      seen[i] = 1;
      while (stack.length) {
        const cur = stack.pop();
        cells.push(cur);
        const x = cur % width;
        const y = (cur / width) | 0;
        for (const [nx, ny] of [
          [x + 1, y],
          [x - 1, y],
          [x, y + 1],
          [x, y - 1],
        ]) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const ni = ny * width + nx;
          if (owners[ni] !== id || seen[ni]) continue;
          seen[ni] = 1;
          stack.push(ni);
        }
      }
      components.push(cells);
    }
    components.sort((a, b) => b.length - a.length);
    for (const cells of components.slice(1)) {
      for (const cell of cells) next[cell] = neighborOwner(owners, width, height, cell, id);
    }
  }
  return next;
}

function neighborOwner(owners, width, height, cell, skip) {
  const x = cell % width;
  const y = (cell / width) | 0;
  for (const [nx, ny] of [
    [x + 1, y],
    [x - 1, y],
    [x, y + 1],
    [x, y - 1],
  ]) {
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    const id = owners[ny * width + nx];
    if (id >= 0 && id !== skip) return id;
  }
  return skip;
}

function compactOwners(owners) {
  const map = new Map();
  let count = 0;
  const next = new Int16Array(owners.length).fill(-1);
  for (let i = 0; i < owners.length; i++) {
    const id = owners[i];
    if (id < 0) continue;
    if (!map.has(id)) map.set(id, count++);
    next[i] = map.get(id);
  }
  return { owners: next, count };
}

function areasOf(owners, count) {
  const areas = Array.from({ length: count }, () => 0);
  for (const id of owners) if (id >= 0) areas[id] += 1;
  return areas;
}

function mergeTiny(owners, width, height, count) {
  const areas = areasOf(owners, count);
  const avg = areas.reduce((a, b) => a + b, 0) / Math.max(1, count);
  const next = owners.slice();
  for (let id = 0; id < count; id++) {
    if (areas[id] === 0 || areas[id] >= avg * 0.28) continue;
    const votes = new Map();
    for (let i = 0; i < owners.length; i++) {
      if (owners[i] !== id) continue;
      const x = i % width;
      const y = (i / width) | 0;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ]) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const other = owners[ny * width + nx];
        if (other >= 0 && other !== id) votes.set(other, (votes.get(other) || 0) + 1);
      }
    }
    let best = -1;
    let bestN = 0;
    for (const [other, n] of votes) {
      if (n > bestN) {
        best = other;
        bestN = n;
      }
    }
    if (best >= 0) {
      for (let i = 0; i < next.length; i++) if (next[i] === id) next[i] = best;
    }
  }
  return compactOwners(next);
}

function fitCount(owners, width, height, count, rng) {
  let current = owners;
  let n = count;
  let guard = 0;
  while (n > 265 && guard < 80) {
    guard += 1;
    const areas = areasOf(current, n);
    let smallest = 0;
    for (let i = 1; i < n; i++) if (areas[i] < areas[smallest]) smallest = i;
    const merged = mergeIntoNeighbor(current, width, height, smallest);
    ({ owners: current, count: n } = compactOwners(merged));
  }
  while (n < 235 && guard < 160) {
    guard += 1;
    const areas = areasOf(current, n);
    let largest = 0;
    for (let i = 1; i < n; i++) if (areas[i] > areas[largest]) largest = i;
    current = splitTerritory(current, width, height, largest, n, rng);
    n += 1;
  }
  return { owners: current, territoryCount: n };
}

function mergeIntoNeighbor(owners, width, height, id) {
  const votes = new Map();
  for (let i = 0; i < owners.length; i++) {
    if (owners[i] !== id) continue;
    const x = i % width;
    const y = (i / width) | 0;
    for (const [nx, ny] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ]) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const other = owners[ny * width + nx];
      if (other >= 0 && other !== id) votes.set(other, (votes.get(other) || 0) + 1);
    }
  }
  let best = -1;
  let bestN = 0;
  for (const [other, n] of votes) {
    if (n > bestN) {
      best = other;
      bestN = n;
    }
  }
  const next = owners.slice();
  if (best >= 0) {
    for (let i = 0; i < next.length; i++) if (next[i] === id) next[i] = best;
  }
  return next;
}

function splitTerritory(owners, width, height, id, newId, rng) {
  const cells = [];
  for (let i = 0; i < owners.length; i++) if (owners[i] === id) cells.push(i);
  if (cells.length < 8) return owners;
  const a = cells[Math.floor(rng() * cells.length)];
  const b = cells[Math.floor(rng() * cells.length)];
  const ax = a % width;
  const ay = (a / width) | 0;
  const bx = b % width;
  const by = (b / width) | 0;
  const next = owners.slice();
  for (const cell of cells) {
    const x = cell % width;
    const y = (cell / width) | 0;
    const da = (x - ax) ** 2 + (y - ay) ** 2;
    const db = (x - bx) ** 2 + (y - by) ** 2;
    if (db < da) next[cell] = newId;
  }
  return next;
}

function keyOf(x, y) {
  return `${x},${y}`;
}

function extractBorders(owners, width, height, rng) {
  const edges = new Map();

  function addEdge(x1, y1, x2, y2, a, b) {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const pair = `${lo}|${hi}`;
    if (!edges.has(pair)) edges.set(pair, { a: lo, b: hi, segs: [] });
    edges.get(pair).segs.push([
      [x1, y1],
      [x2, y2],
    ]);
  }

  for (let y = 0; y <= height; y++) {
    for (let x = 0; x < width; x++) {
      const above = y === 0 ? -1 : owners[(y - 1) * width + x];
      const below = y === height ? -1 : owners[y * width + x];
      if (above !== below) addEdge(x, y, x + 1, y, above, below);
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x <= width; x++) {
      const left = x === 0 ? -1 : owners[y * width + (x - 1)];
      const right = x === width ? -1 : owners[y * width + x];
      if (left !== right) addEdge(x, y, x, y + 1, left, right);
    }
  }

  const borders = [];
  for (const group of edges.values()) {
    const polylines = chainSegments(group.segs);
    for (const line of polylines) {
      const simplified = simplify(line, 0.85);
      const dense = densify(simplified, 7);
      const wobbly = wobble(dense, rng, group.a < 0 || group.b < 0 ? 1.15 : 1.45);
      borders.push({
        a: group.a,
        b: group.b,
        points: wobbly,
      });
    }
  }
  return borders;
}

function chainSegments(segs) {
  const unused = segs.map((seg) => seg);
  const lines = [];
  while (unused.length) {
    const start = unused.pop();
    const line = [start[0], start[1]];
    let grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < unused.length; i++) {
        const [p, q] = unused[i];
        const head = line[0];
        const tail = line[line.length - 1];
        if (same(tail, p)) {
          line.push(q);
          unused.splice(i, 1);
          grew = true;
          break;
        }
        if (same(tail, q)) {
          line.push(p);
          unused.splice(i, 1);
          grew = true;
          break;
        }
        if (same(head, p)) {
          line.unshift(q);
          unused.splice(i, 1);
          grew = true;
          break;
        }
        if (same(head, q)) {
          line.unshift(p);
          unused.splice(i, 1);
          grew = true;
          break;
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

function same(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function simplify(points, epsilon) {
  if (points.length <= 2) return points.map((p) => [p[0], p[1]]);
  const closed = same(points[0], points[points.length - 1]);
  if (closed && points.length > 3) {
    let far = 1;
    let farD = -1;
    for (let i = 1; i < points.length - 1; i++) {
      const d = (points[i][0] - points[0][0]) ** 2 + (points[i][1] - points[0][1]) ** 2;
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    const left = simplify(points.slice(0, far + 1), epsilon);
    const right = simplify(points.slice(far), epsilon);
    return left.slice(0, -1).concat(right);
  }
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let maxD = 0;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const d = perpDist(points[i], points[start], points[end]);
      if (d > maxD) {
        maxD = d;
        index = i;
      }
    }
    if (maxD > epsilon && index >= 0) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, i) => keep[i]).map((p) => [p[0], p[1]]);
}

function perpDist(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / len;
}

function densify(points, step) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(dist / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function wobble(points, rng, amp) {
  if (points.length < 3) return points.map((p) => ({ x: p[0], y: p[1] }));
  const out = [{ x: points[0][0], y: points[0][1] }];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const mag = (rng() - 0.5) * 2 * amp;
    out.push({
      x: cur[0] + (-dy / len) * mag,
      y: cur[1] + (dx / len) * mag,
    });
  }
  const last = points[points.length - 1];
  out.push({ x: last[0], y: last[1] });
  return out;
}

function buildTerritories(owners, width, height, count, borders) {
  const territories = [];
  for (let id = 0; id < count; id++) {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (owners[y * width + x] !== id) continue;
        sx += x + 0.5;
        sy += y + 0.5;
        n += 1;
      }
    }
    const rings = ringsForTerritory(id, borders);
    const polygon = rings[0] || fallbackPolygon(owners, width, height, id);
    territories.push({
      id,
      centroid: { x: n ? sx / n : 0, y: n ? sy / n : 0 },
      polygon,
      rings,
      area: n,
    });
  }
  return territories;
}

function ringsForTerritory(id, borders) {
  const segs = [];
  for (const border of borders) {
    if (border.a !== id && border.b !== id) continue;
    const pts = border.points;
    const forward = border.a === id;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = forward ? pts[i] : pts[pts.length - 1 - i];
      const q = forward ? pts[i + 1] : pts[pts.length - 2 - i];
      segs.push([
        [p.x, p.y],
        [q.x, q.y],
      ]);
    }
  }
  if (!segs.length) return [];
  const unused = segs.slice();
  const rings = [];
  while (unused.length) {
    const start = unused.pop();
    const ring = [start[0], start[1]];
    let guard = 0;
    while (guard++ < 20000) {
      const tail = ring[ring.length - 1];
      if (Math.hypot(tail[0] - ring[0][0], tail[1] - ring[0][1]) < 0.001 && ring.length > 3) break;
      let found = -1;
      for (let i = 0; i < unused.length; i++) {
        if (near(unused[i][0], tail) || near(unused[i][1], tail)) {
          found = i;
          break;
        }
      }
      if (found < 0) break;
      const [p, q] = unused[found];
      unused.splice(found, 1);
      ring.push(near(p, tail) ? q : p);
    }
    if (ring.length >= 3) rings.push(ring.map((p) => ({ x: p[0], y: p[1] })));
    else if (segs.length) {
      const fallback = [];
      for (const [p, q] of segs) {
        fallback.push({ x: p[0], y: p[1] }, { x: q[0], y: q[1] });
      }
      if (fallback.length >= 3) rings.push(fallback);
    }
  }
  rings.sort((a, b) => b.length - a.length);
  return rings;
}

function near(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
}

function fallbackPolygon(owners, width, height, id) {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (owners[y * width + x] !== id) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return [
    { x: minX, y: minY },
    { x: maxX + 1, y: minY },
    { x: maxX + 1, y: maxY + 1 },
    { x: minX, y: maxY + 1 },
  ];
}
