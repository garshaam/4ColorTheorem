import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyTrapReset, findTrappedTerritory, moveWouldTrap } from '../shared/trap.js';
import { pickBotMove } from '../shared/bots.js';
import { mulberry32 } from '../shared/rng.js';

function ownersFrom(list) {
  return list.map((entry) => (entry ? { teamId: entry[0], shade: entry[1] } : null));
}

describe('trapped-tile team reset', () => {
  it('detects a 4-color trap and clears every tile of that team', () => {
    const neighbors = [
      [4],
      [4],
      [4],
      [4],
      [0, 1, 2, 3],
    ];
    const owners = ownersFrom([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      null,
    ]);
    assert.equal(findTrappedTerritory({ owners, neighbors, teamId: 0, colorCount: 4 }), 4);
    const result = applyTrapReset({ owners, neighbors, teamId: 0, colorCount: 4 });
    assert.equal(result.trappedId, 4);
    assert.equal(result.cleared.length, 4);
    assert.deepEqual(owners, [null, null, null, null, null]);
  });

  it('detects a 5-color trap only when all five shades surround the tile', () => {
    const neighbors = [
      [5],
      [5],
      [5],
      [5],
      [5],
      [0, 1, 2, 3, 4],
    ];
    const fourShades = ownersFrom([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      null,
      null,
    ]);
    assert.equal(findTrappedTerritory({ owners: fourShades, neighbors, teamId: 0, colorCount: 5 }), null);

    const fiveShades = ownersFrom([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      null,
    ]);
    assert.equal(findTrappedTerritory({ owners: fiveShades, neighbors, teamId: 0, colorCount: 5 }), 5);
    const result = applyTrapReset({ owners: fiveShades, neighbors, teamId: 0, colorCount: 5 });
    assert.equal(result.cleared.length, 5);
    assert.equal(fiveShades.every((owner) => owner == null), true);
  });

  it('does not treat enemy neighbors as a trap', () => {
    const neighbors = [
      [4],
      [4],
      [4],
      [4],
      [0, 1, 2, 3],
    ];
    const owners = ownersFrom([
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 3],
      null,
    ]);
    assert.equal(findTrappedTerritory({ owners, neighbors, teamId: 0, colorCount: 4 }), null);
    assert.equal(applyTrapReset({ owners, neighbors, teamId: 0, colorCount: 4 }), null);
    assert.equal(owners[0].teamId, 1);
  });
});

describe('bot trap avoidance', () => {
  it('avoids a self-trapping move when a safe legal move exists', () => {
    // Territory 4 is one shade away from trapping team 0.
    // Coloring territory 3 with shade 3 would trap tile 4.
    // Coloring territory 5 is safe.
    const neighbors = [
      [4],
      [4],
      [4],
      [4],
      [0, 1, 2, 3],
      [],
    ];
    const owners = ownersFrom([
      [0, 0],
      [0, 1],
      [0, 2],
      null,
      null,
      null,
    ]);
    assert.equal(
      moveWouldTrap({
        owners,
        neighbors,
        teamId: 0,
        colorCount: 4,
        territoryId: 3,
        shade: 3,
      }),
      true,
    );
    const rng = mulberry32(11);
    for (let i = 0; i < 20; i++) {
      const move = pickBotMove({ owners, neighbors, teamId: 0, colorCount: 4, rng });
      assert.ok(move);
      assert.equal(
        moveWouldTrap({
          owners,
          neighbors,
          teamId: 0,
          colorCount: 4,
          territoryId: move.territoryId,
          shade: move.shade,
        }),
        false,
      );
    }
  });
});
