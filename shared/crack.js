export function sameShadeConflicts({ territoryId, teamId, shade, owners, neighbors }) {
  if (!owners || territoryId < 0 || territoryId >= owners.length) return [];
  if (owners[territoryId]) return [];
  return (neighbors[territoryId] || []).filter((neighborId) => {
    const owner = owners[neighborId];
    return owner && owner.teamId === teamId && owner.shade === shade;
  });
}

export function crackSameShadeNeighbors({ owners, territoryId, teamId, shade, neighbors }) {
  const conflicts = sameShadeConflicts({ territoryId, teamId, shade, owners, neighbors });
  if (!conflicts.length) return null;
  const cleared = conflicts.map((neighborId) => ({
    territoryId: neighborId,
    teamId: owners[neighborId].teamId,
    shade: owners[neighborId].shade,
  }));
  for (const neighborId of conflicts) owners[neighborId] = null;
  return {
    territoryId,
    teamId,
    shade,
    conflicts,
    cleared,
  };
}
