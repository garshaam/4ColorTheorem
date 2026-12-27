import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BOT_DELAYS, botDelayMs, pickBotMove } from '../shared/bots.js';
import { canPlace } from '../shared/rules.js';
import { mulberry32 } from '../shared/rng.js';

describe('bots', () => {
  it('uses difficulty speeds with small jitter around the target delay', () => {
    assert.equal(BOT_DELAYS.slow, 2400);
    assert.equal(BOT_DELAYS.medium, 1100);
    assert.equal(BOT_DELAYS.fast, 400);
    const rng = mulberry32(7);
    for (const difficulty of ['slow', 'medium', 'fast']) {
      const samples = Array.from({ length: 40 }, () => botDelayMs(difficulty, rng));
      const base = BOT_DELAYS[difficulty];
      for (const sample of samples) {
        assert.ok(sample >= base * 0.75);
        assert.ok(sample <= base * 1.25);
      }
      const unique = new Set(samples.map((value) => Math.round(value)));
      assert.ok(unique.size > 3, `${difficulty} delays should jitter`);
    }
  });

  it('always picks a legally valid shade for an unclaimed territory', () => {
    const neighbors = [
      [1, 2],
      [0, 2, 3],
      [0, 1, 3],
      [1, 2],
    ];
    const owners = [
      { teamId: 0, shade: 0 },
      { teamId: 0, shade: 1 },
      null,
      null,
    ];
    const rng = mulberry32(3);
    for (let i = 0; i < 25; i++) {
      const move = pickBotMove({
        owners,
        neighbors,
        teamId: 0,
        colorCount: 4,
        rng,
      });
      assert.ok(move);
      assert.equal(owners[move.territoryId], null);
      assert.equal(
        canPlace({
          territoryId: move.territoryId,
          teamId: 0,
          shade: move.shade,
          owners,
          neighbors,
          colorCount: 4,
        }),
        true,
      );
    }
  });

  it('returns null when the team has no legal move', () => {
    const neighbors = [[1, 2, 3, 4], [0], [0], [0], [0]];
    const owners = [
      null,
      { teamId: 1, shade: 0 },
      { teamId: 1, shade: 1 },
      { teamId: 1, shade: 2 },
      { teamId: 1, shade: 3 },
    ];
    const move = pickBotMove({
      owners,
      neighbors,
      teamId: 1,
      colorCount: 4,
      rng: mulberry32(1),
    });
    assert.equal(move, null);
  });
});
