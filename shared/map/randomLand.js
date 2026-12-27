export function rasterizeRandomLand(width, height, rng) {
  const land = new Uint8Array(width * height);
  const blobs = [];
  const continentCount = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < continentCount; i++) {
    const base = {
      x: width * (0.12 + rng() * 0.76),
      y: height * (0.16 + rng() * 0.68),
      rx: width * (0.10 + rng() * 0.16),
      ry: height * (0.12 + rng() * 0.18),
      rot: rng() * Math.PI,
    };
    blobs.push(base);
    const lumps = 2 + Math.floor(rng() * 3);
    for (let j = 0; j < lumps; j++) {
      blobs.push({
        x: base.x + (rng() - 0.5) * width * 0.16,
        y: base.y + (rng() - 0.5) * height * 0.18,
        rx: width * (0.05 + rng() * 0.09),
        ry: height * (0.06 + rng() * 0.10),
        rot: rng() * Math.PI,
      });
    }
  }
  const islands = 4 + Math.floor(rng() * 5);
  for (let i = 0; i < islands; i++) {
    blobs.push({
      x: width * (0.08 + rng() * 0.84),
      y: height * (0.10 + rng() * 0.80),
      rx: width * (0.025 + rng() * 0.04),
      ry: height * (0.03 + rng() * 0.05),
      rot: rng() * Math.PI,
    });
  }

  const phaseA = rng() * 20;
  const phaseB = rng() * 20;
  const phaseC = rng() * 20;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let field = -1;
      for (const blob of blobs) {
        const dx = x - blob.x;
        const dy = y - blob.y;
        const c = Math.cos(blob.rot);
        const s = Math.sin(blob.rot);
        const lx = dx * c + dy * s;
        const ly = -dx * s + dy * c;
        const v = 1 - (lx * lx) / (blob.rx * blob.rx) - (ly * ly) / (blob.ry * blob.ry);
        if (v > field) field = v;
      }
      const wobble =
        Math.sin((x + phaseA) * 0.037) * Math.cos((y + phaseB) * 0.041) * 0.16 +
        Math.sin((x + phaseC) * 0.081 + y * 0.05) * 0.08;
      if (field + wobble > 0.02) land[y * width + x] = 1;
    }
  }

  keepLargestComponents(land, width, height, 8);
  return land;
}

function keepLargestComponents(land, width, height, keep) {
  const seen = new Uint8Array(land.length);
  const components = [];
  const stack = [];
  for (let i = 0; i < land.length; i++) {
    if (!land[i] || seen[i]) continue;
    const cells = [];
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const cur = stack.pop();
      cells.push(cur);
      const x = cur % width;
      const y = (cur / width) | 0;
      const next = [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ];
      for (const [nx, ny] of next) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = ny * width + nx;
        if (!land[ni] || seen[ni]) continue;
        seen[ni] = 1;
        stack.push(ni);
      }
    }
    components.push(cells);
  }
  components.sort((a, b) => b.length - a.length);
  land.fill(0);
  for (const cells of components.slice(0, keep)) {
    if (cells.length < 40) continue;
    for (const cell of cells) land[cell] = 1;
  }
}
