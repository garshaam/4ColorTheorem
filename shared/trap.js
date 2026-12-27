import { legalShades } from './rules.js';

export function findTrappedTerritory({ owners, neighbors, teamId, colorCount }) {
  for (let territoryId = 0; territoryId < owners.length; territoryId++) {
    if (owners[territoryId]) continue;
    if (legalShades({ territoryId, teamId, owners, neighbors, colorCount }).length === 0) {
      return territoryId;
    }
  }
  return null;
}

export function teamTerritoryIds(owners, teamId) {
  const ids = [];
  owners.forEach((owner, territoryId) => {
    if (owner && owner.teamId === teamId) ids.push(territoryId);
  });
  return ids;
}

export function resetTeamTerritories(owners, teamId) {
  const cleared = [];
  owners.forEach((owner, territoryId) => {
    if (owner && owner.teamId === teamId) {
      cleared.push({ territoryId, shade: owner.shade });
      owners[territoryId] = null;
    }
  });
  return cleared;
}

export function applyTrapReset({ owners, neighbors, teamId, colorCount }) {
  const trappedId = findTrappedTerritory({ owners, neighbors, teamId, colorCount });
  if (trappedId == null) return null;
  const cleared = resetTeamTerritories(owners, teamId);
  return { teamId, trappedId, cleared };
}

export function moveWouldTrap({ owners, neighbors, teamId, colorCount, territoryId, shade }) {
  const next = owners.map((owner) => (owner ? { ...owner } : null));
  next[territoryId] = { teamId, shade };
  return findTrappedTerritory({ owners: next, neighbors, teamId, colorCount }) != null;
}
