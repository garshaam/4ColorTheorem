export const MIN_TEAMS = 2;
export const MAX_TEAMS = 8;
export const MAX_PER_TEAM = 10;

export function teamCountValid(teamCount) {
  return Number.isInteger(teamCount) && teamCount >= MIN_TEAMS && teamCount <= MAX_TEAMS;
}

export function teamHasRoom(playerCount) {
  return playerCount < MAX_PER_TEAM;
}

export function clampTeamCount(teamCount) {
  const value = Number(teamCount);
  if (!Number.isFinite(value)) return MIN_TEAMS;
  return Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, Math.round(value)));
}

export function legalShades({ territoryId, teamId, owners, neighbors, colorCount }) {
  if (owners[territoryId]) return [];
  const blocked = new Set();
  for (const neighborId of neighbors[territoryId] || []) {
    const owner = owners[neighborId];
    if (owner && owner.teamId === teamId) blocked.add(owner.shade);
  }
  const legal = [];
  for (let shade = 0; shade < colorCount; shade++) {
    if (!blocked.has(shade)) legal.push(shade);
  }
  return legal;
}

export function canPlace({ territoryId, teamId, shade, owners, neighbors, colorCount }) {
  if (!Number.isInteger(territoryId) || territoryId < 0 || territoryId >= owners.length) return false;
  if (!Number.isInteger(teamId) || teamId < 0 || teamId >= 8) return false;
  if (!Number.isInteger(shade) || shade < 0 || shade >= colorCount) return false;
  return legalShades({ territoryId, teamId, owners, neighbors, colorCount }).includes(shade);
}

export function scoreTerritories(owners, teamCount) {
  const scores = Array.from({ length: teamCount }, () => 0);
  for (const owner of owners) {
    if (owner && owner.teamId >= 0 && owner.teamId < teamCount) scores[owner.teamId] += 1;
  }
  return scores;
}

export function findWinners(scores) {
  const best = Math.max(...scores);
  const winners = [];
  scores.forEach((score, teamId) => {
    if (score === best) winners.push(teamId);
  });
  return winners;
}

export function teamHasLegalMove({ owners, neighbors, teamId, colorCount }) {
  for (let territoryId = 0; territoryId < owners.length; territoryId++) {
    if (owners[territoryId]) continue;
    if (legalShades({ territoryId, teamId, owners, neighbors, colorCount }).length) return true;
  }
  return false;
}

export function gameShouldEnd({ owners, neighbors, teamIds, colorCount }) {
  if (owners.every(Boolean)) return true;
  return teamIds.every((teamId) => !teamHasLegalMove({ owners, neighbors, teamId, colorCount }));
}
