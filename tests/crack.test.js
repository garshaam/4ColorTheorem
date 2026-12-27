import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { crackSameShadeNeighbors, sameShadeConflicts } from '../shared/crack.js';
import { canPlace, scoreTerritories } from '../shared/rules.js';
import { readFileSync } from 'node:fs';

function ownersFrom(list) {
  return list.map((entry) => (entry ? { teamId: entry[0], shade: entry[1] } : null));
}

describe('same-color neighbor crack', () => {
  const neighbors = [
    [1, 2],
    [0, 2],
    [0, 1],
  ];

  it('cracks the clicked tile and resets same-team same-shade neighbors', () => {
    const owners = ownersFrom([[0, 1], null, [0, 2]]);
    assert.equal(canPlace({ territoryId: 1, teamId: 0, shade: 1, owners, neighbors, colorCount: 4 }), false);
    assert.deepEqual(sameShadeConflicts({ territoryId: 1, teamId: 0, shade: 1, owners, neighbors }), [0]);
    const result = crackSameShadeNeighbors({ owners, territoryId: 1, teamId: 0, shade: 1, neighbors });
    assert.equal(result.territoryId, 1);
    assert.deepEqual(result.conflicts, [0]);
    assert.equal(owners[0], null);
    assert.equal(owners[1], null);
    assert.deepEqual(scoreTerritories(owners, 1), [1]);
  });

  it('leaves enemy neighbors alone and keeps that click legal', () => {
    const owners = ownersFrom([[1, 1], null, [2, 1]]);
    assert.equal(canPlace({ territoryId: 1, teamId: 0, shade: 1, owners, neighbors, colorCount: 4 }), true);
    assert.deepEqual(sameShadeConflicts({ territoryId: 1, teamId: 0, shade: 1, owners, neighbors }), []);
    assert.equal(crackSameShadeNeighbors({ owners, territoryId: 1, teamId: 0, shade: 1, neighbors }), null);
    assert.equal(owners[0].teamId, 1);
  });
});

describe('unified lobby and bot names', () => {
  it('does not offer a separate Play vs Bots button', () => {
    const source = readFileSync(new URL('../client/main.js', import.meta.url), 'utf8');
    assert.equal(source.includes('Play vs Bots'), false);
    assert.equal(source.includes('play-bots'), false);
    assert.equal(source.includes('Create room'), true);
    assert.equal(source.includes('Join room'), true);
  });
});
