import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../shared/map/generate.js';
import { neighborsFromSharedEdges, cornerTouchOnly } from '../shared/map/adjacency.js';

function fingerprint(map) {
  return map.territories
    .map((territory) => `${territory.centroid.x.toFixed(2)},${territory.centroid.y.toFixed(2)}:${territory.polygon.length}`)
    .join('|');
}

describe('map generation', () => {
  it('builds about 250 territories for random and world maps', () => {
    const random = generateMap({ seed: 11, mapType: 'random' });
    const world = generateMap({ seed: 11, mapType: 'world' });
    for (const map of [random, world]) {
      assert.ok(map.territories.length >= 235, `too few territories: ${map.territories.length}`);
      assert.ok(map.territories.length <= 265, `too many territories: ${map.territories.length}`);
      assert.equal(map.neighbors.length, map.territories.length);
      for (const territory of map.territories) {
        assert.ok(territory.polygon.length >= 3);
        assert.ok(Number.isFinite(territory.centroid.x));
        assert.ok(Number.isFinite(territory.centroid.y));
      }
    }
  });

  it('randomizes internal borders from the seed', () => {
    const a = generateMap({ seed: 21, mapType: 'world' });
    const b = generateMap({ seed: 22, mapType: 'world' });
    const c = generateMap({ seed: 21, mapType: 'world' });
    assert.notEqual(fingerprint(a), fingerprint(b));
    assert.equal(fingerprint(a), fingerprint(c));
    const randomA = generateMap({ seed: 5, mapType: 'random' });
    const randomB = generateMap({ seed: 6, mapType: 'random' });
    assert.notEqual(fingerprint(randomA), fingerprint(randomB));
  });

  it('computes adjacency from shared border edges, not corner touches', () => {
    const map = generateMap({ seed: 99, mapType: 'random' });
    for (let i = 0; i < map.neighbors.length; i++) {
      for (const j of map.neighbors[i]) {
        assert.ok(j !== i);
        assert.ok(map.neighbors[j].includes(i), `adjacency must be symmetric for ${i}-${j}`);
      }
    }
    const shared = map.borders.filter((border) => border.a >= 0 && border.b >= 0);
    assert.ok(shared.length > 100);
    for (const border of shared) {
      assert.ok(border.points.length >= 2);
      assert.ok(map.neighbors[border.a].includes(border.b));
    }

    const owners = new Int16Array([
      0, 1, 1,
      1, 2, 1,
      1, 1, 1,
    ]);
    const neighbors = neighborsFromSharedEdges(owners, 3, 3, 3);
    assert.equal(neighbors[0].includes(1), true);
    assert.equal(neighbors[0].includes(2), false, 'corner-only contact is not adjacency');
    assert.equal(cornerTouchOnly(owners, 3, 3, 0, 2), true);
  });
});
