import { shadeStyle } from '../shared/palettes.js';

export function createMapView(canvas, { onPick }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const cache = document.createElement('canvas');
  const cacheCtx = cache.getContext('2d', { alpha: false });
  const state = {
    map: null,
    owners: [],
    colorCount: 4,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    hoverId: -1,
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      cache.width = width;
      cache.height = height;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rebuildCache();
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
    rebuildCache();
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

  function rebuildCache() {
    const rect = canvas.getBoundingClientRect();
    cacheCtx.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
    cacheCtx.fillStyle = '#c5d7e0';
    cacheCtx.fillRect(0, 0, rect.width, rect.height);
    drawPaperNoise(cacheCtx, rect.width, rect.height);
    if (!state.map) {
      blit();
      return;
    }

    cacheCtx.save();
    cacheCtx.translate(state.offsetX, state.offsetY);
    cacheCtx.scale(state.scale, state.scale);
    for (const territory of state.map.territories) {
      fillTerritory(cacheCtx, territory, state.owners[territory.id]);
    }
    strokeBorders(cacheCtx);
    cacheCtx.restore();
    blit();
  }

  function paintTerritory(territoryId) {
    if (!state.map) return;
    const territory = state.map.territories[territoryId];
    if (!territory) return;
    cacheCtx.save();
    cacheCtx.translate(state.offsetX, state.offsetY);
    cacheCtx.scale(state.scale, state.scale);
    fillTerritory(cacheCtx, territory, state.owners[territoryId]);
    strokeBorders(cacheCtx, territoryId);
    cacheCtx.restore();
    blit();
  }

  function blit() {
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache, 0, 0);
    if (state.hoverId >= 0 && state.map) {
      const territory = state.map.territories[state.hoverId];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      ctx.translate(state.offsetX, state.offsetY);
      ctx.scale(state.scale, state.scale);
      trace(ctx, territory);
      ctx.strokeStyle = 'rgba(43,33,24,0.55)';
      ctx.lineWidth = 1.4 / state.scale;
      ctx.stroke();
      ctx.restore();
    }
  }

  function fillTerritory(target, territory, owner) {
    trace(target, territory);
    if (!owner) {
      target.fillStyle = '#f7edd4';
      target.fill();
      hatch(target, territory, '#cbb892', 28, 0.55);
      return;
    }
    const shade = shadeStyle(owner.teamId, owner.shade, state.colorCount);
    target.fillStyle = shade.fill;
    target.fill();
    hatch(target, territory, 'rgba(40,24,12,0.55)', shade.hatchAngle, 1);
    if (territory.area >= 70) {
      target.save();
      trace(target, territory);
      target.clip();
      target.fillStyle = isDark(shade.fill) ? '#fff6df' : '#2b2118';
      target.font = `${Math.max(10, 12 / Math.sqrt(state.scale))}px "Comic Sans MS", "Comic Neue", cursive`;
      target.textAlign = 'center';
      target.textBaseline = 'middle';
      target.fillText(shade.label, territory.centroid.x, territory.centroid.y);
      target.restore();
    }
  }

  function hatch(target, territory, color, angle, alpha) {
    target.save();
    trace(target, territory);
    target.clip();
    target.globalAlpha = alpha;
    target.strokeStyle = color;
    target.lineWidth = 1.35 / Math.sqrt(state.scale);
    const rad = (angle * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const span = 900;
    for (let i = -span; i < span; i += 5.5) {
      target.beginPath();
      target.moveTo(territory.centroid.x + -dy * i - dx * span, territory.centroid.y + dx * i - dy * span);
      target.lineTo(territory.centroid.x + -dy * i + dx * span, territory.centroid.y + dx * i + dy * span);
      target.stroke();
    }
    target.restore();
  }

  function strokeBorders(target, onlyTerritoryId = null) {
    target.lineJoin = 'round';
    target.lineCap = 'round';
    for (const border of state.map.borders) {
      if (onlyTerritoryId != null && border.a !== onlyTerritoryId && border.b !== onlyTerritoryId) continue;
      target.beginPath();
      border.points.forEach((point, index) => {
        if (index === 0) target.moveTo(point.x, point.y);
        else target.lineTo(point.x, point.y);
      });
      const coast = border.a < 0 || border.b < 0;
      target.strokeStyle = coast ? '#1b140e' : '#24180f';
      target.lineWidth = (coast ? 3.4 : 2.7) / Math.sqrt(state.scale);
      target.stroke();
    }
  }

  function trace(target, territory) {
    const rings = territory.rings?.length ? territory.rings : [territory.polygon];
    target.beginPath();
    for (const ring of rings) {
      ring.forEach((point, index) => {
        if (index === 0) target.moveTo(point.x, point.y);
        else target.lineTo(point.x, point.y);
      });
      target.closePath();
    }
  }

  function drawPaperNoise(target, width, height) {
    target.save();
    target.globalAlpha = 0.08;
    for (let i = 0; i < 80; i++) {
      target.fillStyle = i % 2 ? '#8aa0aa' : '#efe2c0';
      target.fillRect((i * 97) % width, (i * 53) % height, 18, 10);
    }
    target.restore();
  }

  function zoomAt(clientX, clientY, factor) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const world = screenToWorld(x, y);
    state.scale = Math.min(8, Math.max(0.25, state.scale * factor));
    state.offsetX = x - world.x * state.scale;
    state.offsetY = y - world.y * state.scale;
    rebuildCache();
  }

  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(clientX - rect.left, clientY - rect.top);
    const id = hitTest(world.x, world.y);
    if (id >= 0) onPick(id);
  }

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.12 : 0.89);
  }, { passive: false });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pickAt(event.clientX, event.clientY);
  });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
    const hoverId = hitTest(world.x, world.y);
    if (hoverId === state.hoverId) return;
    state.hoverId = hoverId;
    blit();
  });

  window.addEventListener('resize', () => {
    resize();
    fit();
  });

  return {
    setGame(map, owners, colorCount) {
      const first = !state.map || state.map !== map;
      state.map = map;
      state.colorCount = colorCount;
      if (first) {
        state.owners = owners.map((owner) => (owner ? { ...owner } : null));
        resize();
        fit();
        requestAnimationFrame(() => {
          resize();
          fit();
        });
        return;
      }
      this.setOwners(owners);
    },
    setOwners(owners) {
      const previous = state.owners;
      state.owners = owners.map((owner) => (owner ? { ...owner } : null));
      if (!previous.length) {
        rebuildCache();
        return;
      }
      let changed = 0;
      let lastChanged = -1;
      for (let i = 0; i < state.owners.length; i++) {
        const before = previous[i];
        const after = state.owners[i];
        const same = (!before && !after) || (before && after && before.teamId === after.teamId && before.shade === after.shade);
        if (!same) {
          changed += 1;
          lastChanged = i;
        }
      }
      if (changed === 0) {
        blit();
        return;
      }
      if (changed === 1) paintTerritory(lastChanged);
      else rebuildCache();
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
