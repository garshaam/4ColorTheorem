import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TEAMS,
  MIN_TEAMS,
  MAX_PER_TEAM,
  canPlace,
  legalShades,
  scoreTerritories,
  findWinners,
  gameShouldEnd,
  teamCountValid,
  teamHasRoom,
} from '../shared/rules.js';
import { TEAM_FAMILIES, shadesForTeam } from '../shared/palettes.js';

function ownersFrom(list) {
  return list.map((entry) => (entry ? { teamId: entry[0], shade: entry[1] } : null));
}

describe('team and palette caps', () => {
  it('allows 2 to 8 teams and rejects values outside that range', () => {
    assert.equal(MIN_TEAMS, 2);
    assert.equal(MAX_TEAMS, 8);
    assert.equal(teamCountValid(2), true);
    assert.equal(teamCountValid(8), true);
    assert.equal(teamCountValid(1), false);
    assert.equal(teamCountValid(9), false);
  });

  it('caps each team at 10 players including bots', () => {
    assert.equal(MAX_PER_TEAM, 10);
    assert.equal(teamHasRoom(9), true);
    assert.equal(teamHasRoom(10), false);
  });

  it('gives 8 distinct color families and 4 or 5 distinguishable shades', () => {
    assert.equal(TEAM_FAMILIES.length, 8);
    const names = new Set(TEAM_FAMILIES.map((team) => team.family));
    assert.equal(names.size, 8);
    for (let teamId = 0; teamId < 8; teamId++) {
      const four = shadesForTeam(teamId, 4);
      const five = shadesForTeam(teamId, 5);
      assert.equal(four.length, 4);
      assert.equal(five.length, 5);
      const fourKeys = new Set(four.map((shade) => shade.fill));
      const fiveKeys = new Set(five.map((shade) => shade.fill));
      assert.equal(fourKeys.size, 4);
      assert.equal(fiveKeys.size, 5);
      for (const shade of five) {
        assert.equal(typeof shade.hatchAngle, 'number');
        assert.equal(typeof shade.label, 'string');
      }
    }
  });
});

describe('4-color and 5-color placement', () => {
  const neighbors = [
    [1, 2],
    [0, 2],
    [0, 1],
  ];

  it('rejects the same shade next to the same team', () => {
    const owners = ownersFrom([[0, 1], null, null]);
    assert.equal(canPlace({ territoryId: 1, teamId: 0, shade: 1, owners, neighbors, colorCount: 4 }), false);
    assert.equal(canPlace({ territoryId: 1, teamId: 0, shade: 2, owners, neighbors, colorCount: 4 }), true);
  });

  it('allows a different shade of the same team next to a teammate', () => {
    const owners = ownersFrom([[0, 0], null, [0, 2]]);
    const legal = legalShades({ territoryId: 1, teamId: 0, owners, neighbors, colorCount: 4 });
    assert.deepEqual(legal, [1, 3]);
  });

  it('always allows any team shade next to an enemy, even the same shade number', () => {
    const owners = ownersFrom([[1, 2], null, [2, 2]]);
    assert.equal(canPlace({ territoryId: 1, teamId: 0, shade: 2, owners, neighbors, colorCount: 4 }), true);
    const legal = legalShades({ territoryId: 1, teamId: 0, owners, neighbors, colorCount: 5 });
    assert.deepEqual(legal, [0, 1, 2, 3, 4]);
  });

  it('rejects coloring a claimed territory and out-of-range shades', () => {
    const owners = ownersFrom([[0, 0], null, null]);
    assert.equal(canPlace({ territoryId: 0, teamId: 1, shade: 0, owners, neighbors, colorCount: 4 }), false);
    assert.equal(canPlace({ territoryId: 1, teamId: 0, shade: 4, owners, neighbors, colorCount: 4 }), false);
    assert.equal(canPlace({ territoryId: 1, teamId: 0, shade: 4, owners, neighbors, colorCount: 5 }), true);
  });
});

describe('game end and scoring', () => {
  it('ends when the map is full and picks the team with the most territories', () => {
    const neighbors = [[1], [0, 2], [1]];
    const owners = ownersFrom([[0, 0], [1, 0], [0, 1]]);
    assert.equal(gameShouldEnd({ owners, neighbors, teamIds: [0, 1], colorCount: 4 }), true);
    const scores = scoreTerritories(owners, 2);
    assert.deepEqual(scores, [2, 1]);
    assert.deepEqual(findWinners(scores), [0]);
  });

  it('ends when no team has a legal move left, even if tiles remain', () => {
    // Territory 1 is unclaimed. Team 0 already used every shade on its neighbors,
    // and team 1 is the only other team but is boxed by its own four shades.
    const neighbors = [
      [4],
      [4],
      [4],
      [4],
      [0, 1, 2, 3, 5, 6, 7, 8],
      [4],
      [4],
      [4],
      [4],
    ];
    const owners = ownersFrom([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      null,
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 3],
    ]);
    assert.equal(gameShouldEnd({ owners, neighbors, teamIds: [0, 1], colorCount: 4 }), true);
    const scores = scoreTerritories(owners, 2);
    assert.deepEqual(scores, [4, 4]);
    assert.deepEqual(findWinners(scores), [0, 1]);
  });

  it('does not end while a team still has a legal placement', () => {
    const neighbors = [[1], [0]];
    const owners = ownersFrom([[0, 0], null]);
    assert.equal(gameShouldEnd({ owners, neighbors, teamIds: [0, 1], colorCount: 4 }), false);
  });
});
