import { legalShades } from './rules.js';
import { moveWouldTrap } from './trap.js';
import { pick } from './rng.js';

export const BOT_DELAYS = {
  slow: 2400,
  medium: 1100,
  fast: 400,
};

export function botDelayMs(difficulty, rng) {
  const base = BOT_DELAYS[difficulty] ?? BOT_DELAYS.medium;
  const jitter = 0.82 + rng() * 0.36;
  return Math.round(base * jitter);
}

export function pickBotMove({ owners, neighbors, teamId, colorCount, rng }) {
  const safe = [];
  const risky = [];
  for (let territoryId = 0; territoryId < owners.length; territoryId++) {
    if (owners[territoryId]) continue;
    const shades = legalShades({ territoryId, teamId, owners, neighbors, colorCount });
    for (const shade of shades) {
      const move = { territoryId, shade };
      if (moveWouldTrap({ owners, neighbors, teamId, colorCount, territoryId, shade })) risky.push(move);
      else safe.push(move);
    }
  }
  const options = safe.length ? safe : risky;
  if (!options.length) return null;
  return pick(rng, options);
}
