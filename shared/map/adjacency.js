function idx(x, y, width) {
  return y * width + x;
}

export function neighborsFromSharedEdges(owners, width, height, territoryCount) {
  const sets = Array.from({ length: territoryCount }, () => new Set());
  const edgeCount = Array.from({ length: territoryCount }, () => new Map());

  function touch(a, b) {
    if (a < 0 || b < 0 || a === b) return;
    if (a >= territoryCount || b >= territoryCount) return;
    edgeCount[a].set(b, (edgeCount[a].get(b) || 0) + 1);
    edgeCount[b].set(a, (edgeCount[b].get(a) || 0) + 1);
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const here = owners[idx(x, y, width)];
      if (x + 1 < width) touch(here, owners[idx(x + 1, y, width)]);
      if (y + 1 < height) touch(here, owners[idx(x, y + 1, width)]);
    }
  }

  for (let a = 0; a < territoryCount; a++) {
    for (const [b, count] of edgeCount[a]) {
      if (count >= 1) sets[a].add(b);
    }
  }
  return sets.map((set) => [...set].sort((a, b) => a - b));
}

export function cornerTouchOnly(owners, width, height, a, b) {
  let sharedEdge = false;
  let sharedCorner = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (owners[idx(x, y, width)] !== a) continue;
      const deltas = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ];
      for (const [dx, dy] of deltas) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        if (owners[idx(nx, ny, width)] !== b) continue;
        if (dx === 0 || dy === 0) sharedEdge = true;
        else sharedCorner = true;
      }
    }
  }
  return sharedCorner && !sharedEdge;
}

export function neighborsFromBorders(borders, territoryCount) {
  const sets = Array.from({ length: territoryCount }, () => new Set());
  for (const border of borders) {
    if (border.a < 0 || border.b < 0) continue;
    if (!border.points || border.points.length < 2) continue;
    sets[border.a].add(border.b);
    sets[border.b].add(border.a);
  }
  return sets.map((set) => [...set].sort((a, b) => a - b));
}
