import { shadeStyle } from '../shared/palettes.js';

export function createMapView(canvas, { onPick }) {
  const ctx = canvas.getContext('2d');
  const state = {
    map: null,
    owners: [],
    colorCount: 4,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    moved: false,
    lastX: 0,
    lastY: 0,
    hoverId: -1,
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function fit() {
    if (!state.map) return;
    const rect = canvas.getBoundingClientRect();
    const pad = 36;
    const sx = (rect.width - pad * 2) / state.map.width;
    const sy = (rect.height - pad * 2) / state.map.height;
    state.scale = Math.max(0.2, Math.min(sx, sy));
    state.offsetX = (rect.width - state.map.width * state.scale) / 2;
    state.offsetY = (rect.height - state.map.height * state.scale) / 2;
    draw();
  }

  function screenToWorld(x, y) {
    return {
      x: (x - state.offsetX) / state.scale,
      y: (y - state.offsetY) / state.scale,
    };
  }

  function hitTest(worldX, worldY) {
    if (!state.map) return -1;
    for (let i = state.map.territories.length - 1; i >= 0; i--) {
      const territory = state.map.territories[i];
      const rings = territory.rings?.length ? territory.rings : [territory.polygon];
      if (rings.some((ring) => pointInPoly(worldX, worldY, ring))) return territory.id;
    }
    return -1;
  }

  function draw() {
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.fillStyle = '#c5d7e0';
    ctx.fillRect(0, 0, rect.width, rect.height);
    drawPaperNoise(rect.width, rect.height);
    if (!state.map) return;

    ctx.save();
    ctx.translate(state.offsetX, state.offsetY);
    ctx.scale(state.scale, state.scale);

    for (const territory of state.map.territories) {
      const owner = state.owners[territory.id];
      fillTerritory(territory, owner);
    }

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const border of state.map.borders) {
      ctx.beginPath();
      border.points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      const coast = border.a < 0 || border.b < 0;
      ctx.strokeStyle = coast ? '#1b140e' : '#24180f';
      ctx.lineWidth = (coast ? 3.4 : 2.7) / Math.sqrt(state.scale);
      ctx.stroke();
    }

    if (state.hoverId >= 0) {
      const territory = state.map.territories[state.hoverId];
      trace(territory);
      ctx.strokeStyle = 'rgba(43,33,24,0.55)';
      ctx.lineWidth = 1.4 / state.scale;
      ctx.stroke();
    }

    ctx.restore();
  }

  function fillTerritory(territory, owner) {
    trace(territory);
    if (!owner) {
      ctx.fillStyle = '#f7edd4';
      ctx.fill();
      hatch(territory, '#cbb892', 28, 0.55);
      return;
    }
    const shade = shadeStyle(owner.teamId, owner.shade, state.colorCount);
    ctx.fillStyle = shade.fill;
    ctx.fill();
    hatch(territory, 'rgba(40,24,12,0.55)', shade.hatchAngle, 1);
    if (territory.area >= 70) {
      ctx.save();
      trace(territory);
      ctx.clip();
      ctx.fillStyle = isDark(shade.fill) ? '#fff6df' : '#2b2118';
      ctx.font = `${Math.max(10, 12 / Math.sqrt(state.scale))}px "Comic Sans MS", "Comic Neue", cursive`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shade.label, territory.centroid.x, territory.centroid.y);
      ctx.restore();
    }
  }

  function hatch(territory, color, angle, alpha) {
    ctx.save();
    trace(territory);
    ctx.clip();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.35 / Math.sqrt(state.scale);
    const rad = (angle * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const span = 900;
    for (let i = -span; i < span; i += 5.5) {
      ctx.beginPath();
      ctx.moveTo(territory.centroid.x + -dy * i - dx * span, territory.centroid.y + dx * i - dy * span);
      ctx.lineTo(territory.centroid.x + -dy * i + dx * span, territory.centroid.y + dx * i + dy * span);
      ctx.stroke();
    }
    ctx.restore();
  }

  function trace(territory) {
    const rings = territory.rings?.length ? territory.rings : [territory.polygon];
    ctx.beginPath();
    for (const ring of rings) {
      ring.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
    }
  }

  function drawPaperNoise(width, height) {
    ctx.save();
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = i % 2 ? '#8aa0aa' : '#efe2c0';
      ctx.fillRect((i * 97) % width, (i * 53) % height, 18, 10);
    }
    ctx.restore();
  }

  function zoomAt(clientX, clientY, factor) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const world = screenToWorld(x, y);
    state.scale = Math.min(8, Math.max(0.25, state.scale * factor));
    state.offsetX = x - world.x * state.scale;
    state.offsetY = y - world.y * state.scale;
    draw();
  }

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.12 : 0.89);
  }, { passive: false });

  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    state.dragging = true;
    state.moved = false;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    canvas.classList.add('dragging');
  });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
    state.hoverId = hitTest(world.x, world.y);
    if (state.dragging) {
      const dx = event.clientX - state.lastX;
      const dy = event.clientY - state.lastY;
      if (Math.hypot(dx, dy) > 3) state.moved = true;
      if (state.moved) {
        state.offsetX += dx;
        state.offsetY += dy;
        state.lastX = event.clientX;
        state.lastY = event.clientY;
      }
    }
    draw();
  });

  function endPointer(event) {
    if (!state.dragging) return;
    state.dragging = false;
    canvas.classList.remove('dragging');
    if (!state.moved) {
      const rect = canvas.getBoundingClientRect();
      const world = screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
      const id = hitTest(world.x, world.y);
      if (id >= 0) onPick(id);
    }
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', () => {
    state.dragging = false;
    canvas.classList.remove('dragging');
  });

  window.addEventListener('resize', resize);

  return {
    setGame(map, owners, colorCount) {
      const first = !state.map;
      state.map = map;
      state.owners = owners;
      state.colorCount = colorCount;
      resize();
      if (first) fit();
      else draw();
      requestAnimationFrame(() => {
        resize();
        if (first) fit();
      });
    },
    zoomIn() {
      const rect = canvas.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1.18);
    },
    zoomOut() {
      const rect = canvas.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 0.84);
    },
    reset: fit,
    resize,
  };
}

function isDark(hex) {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 120;
}

function pointInPoly(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
