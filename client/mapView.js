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
    charge: null,
    shakeId: -1,
    shakeUntil: 0,
    shatter: null,
    trappedId: -1,
    trappedUntil: 0,
    pendingOwners: null,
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
    fit();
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
    const now = performance.now();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    if (state.shakeId >= 0 && now < state.shakeUntil) {
      const wobble = Math.sin(now / 18) * 3;
      ctx.translate(wobble, Math.cos(now / 16) * 2);
    }
    ctx.translate(state.offsetX, state.offsetY);
    ctx.scale(state.scale, state.scale);
    if (state.hoverId >= 0 && state.map) {
      const territory = state.map.territories[state.hoverId];
      trace(ctx, territory);
      ctx.strokeStyle = 'rgba(43,33,24,0.55)';
      ctx.lineWidth = 1.4 / state.scale;
      ctx.stroke();
    }
    if (state.trappedId >= 0 && now < state.trappedUntil && state.map) {
      const territory = state.map.territories[state.trappedId];
      trace(ctx, territory);
      ctx.strokeStyle = '#8b1e1e';
      ctx.lineWidth = 3.2 / state.scale;
      ctx.stroke();
    }
    if (state.shatter && state.map) drawShatter(now);
    if (state.charge && state.map) drawCharge(now);
    ctx.restore();
    if (needsAnimation(now)) requestAnimationFrame(blit);
  }

  function needsAnimation(now) {
    return Boolean(
      state.charge ||
      state.shatter ||
      (state.shakeId >= 0 && now < state.shakeUntil) ||
      (state.trappedId >= 0 && now < state.trappedUntil),
    );
  }

  function drawCharge(now) {
    const charge = state.charge;
    const territory = state.map.territories[charge.territoryId];
    if (!territory) return;
    const radius = Math.max(16, 22 / Math.sqrt(state.scale));
    const pulse = 1 + Math.max(0, 1 - (now - charge.pulsedAt) / 160) * 0.22;
    ctx.save();
    ctx.translate(territory.centroid.x, territory.centroid.y);
    ctx.scale(pulse, pulse);
    ctx.beginPath();
    ctx.arc(0, 0, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,248,232,0.88)';
    ctx.fill();
    ctx.strokeStyle = '#2b2118';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const gap = 0.22;
    const sweep = (Math.PI * 2) / charge.needed;
    for (let i = 0; i < charge.needed; i++) {
      const start = -Math.PI / 2 + i * sweep + gap / 2;
      const end = start + sweep - gap;
      ctx.beginPath();
      ctx.arc(0, 0, radius, start, end);
      ctx.strokeStyle = i < charge.clicks ? charge.color : 'rgba(43,33,24,0.4)';
      ctx.lineWidth = i < charge.clicks ? 5.4 : 2.8;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShatter(now) {
    const shatter = state.shatter;
    const t = Math.min(1, (now - shatter.startedAt) / 720);
    const fade = 1 - t;
    for (const item of shatter.cleared) {
      const territory = state.map.territories[item.territoryId];
      if (!territory) continue;
      ctx.save();
      const jitter = (1 - t) * Math.sin(now / 20 + item.territoryId) * 2.4;
      ctx.translate(jitter, -jitter * 0.6);
      trace(ctx, territory);
      ctx.globalAlpha = fade;
      ctx.fillStyle = item.fill;
      ctx.fill();
      ctx.globalAlpha = 0.15 + (1 - fade) * 0.85;
      ctx.fillStyle = '#f7edd4';
      ctx.fill();
      ctx.globalAlpha = 1;
      drawCracks(territory, t);
      ctx.restore();
    }
    if (t >= 1) {
      state.shatter = null;
      if (state.pendingOwners) {
        const owners = state.pendingOwners;
        state.pendingOwners = null;
        applyOwners(owners);
      }
    }
  }

  function drawCracks(territory, t) {
    ctx.save();
    trace(ctx, territory);
    ctx.clip();
    ctx.strokeStyle = '#1b140e';
    ctx.lineWidth = 1.6 / Math.sqrt(state.scale);
    ctx.lineJoin = 'round';
    const reach = 8 + t * 22;
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 + territory.id * 0.3;
      ctx.beginPath();
      ctx.moveTo(territory.centroid.x, territory.centroid.y);
      let x = territory.centroid.x;
      let y = territory.centroid.y;
      for (let step = 1; step <= 4; step++) {
        const jag = ((step * 17 + i * 9 + territory.id) % 7) - 3;
        x += Math.cos(angle) * (reach / 4) + jag * 0.4;
        y += Math.sin(angle) * (reach / 4) - jag * 0.3;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function applyOwners(owners) {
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
    if (changed === 0) blit();
    else if (changed === 1) paintTerritory(lastChanged);
    else rebuildCache();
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

  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(clientX - rect.left, clientY - rect.top);
    const id = hitTest(world.x, world.y);
    if (id >= 0) onPick(id);
  }

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
  }, { passive: false });

  canvas.addEventListener('gesturestart', (event) => {
    event.preventDefault();
  });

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
      if (state.shatter) {
        state.pendingOwners = owners;
        return;
      }
      applyOwners(owners);
    },
    setCharge(charge) {
      state.charge = charge;
      blit();
    },
    shakeTerritory(territoryId) {
      state.shakeId = territoryId;
      state.shakeUntil = performance.now() + 280;
      blit();
    },
    playShatter({ cleared, trappedId, fills }) {
      state.charge = null;
      state.shatter = {
        startedAt: performance.now(),
        cleared: cleared.map((item) => ({
          territoryId: item.territoryId,
          fill: fills[item.territoryId] || '#cccccc',
        })),
      };
      state.trappedId = trappedId;
      state.trappedUntil = performance.now() + 1600;
      blit();
    },
    resize,
    screenPoint(territoryId) {
      if (!state.map) return null;
      const territory = state.map.territories[territoryId];
      if (!territory) return null;
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + state.offsetX + territory.centroid.x * state.scale,
        y: rect.top + state.offsetY + territory.centroid.y * state.scale,
      };
    },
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
