import { legalShades } from './rules.js';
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
  const options = [];
  for (let territoryId = 0; territoryId < owners.length; territoryId++) {
    if (owners[territoryId]) continue;
    const shades = legalShades({ territoryId, teamId, owners, neighbors, colorCount });
    if (shades.length) options.push({ territoryId, shades });
  }
  if (!options.length) return null;
  const choice = pick(rng, options);
  return {
    territoryId: choice.territoryId,
    shade: pick(rng, choice.shades),
  };
}
