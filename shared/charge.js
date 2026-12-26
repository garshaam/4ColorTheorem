export const CHARGE_TIMEOUT_MS = 2000;

export function clicksNeeded(shade) {
  return shade + 1;
}

export function createCharge() {
  return {
    territoryId: null,
    shade: null,
    clicks: 0,
    startedAt: 0,
  };
}

export function clearCharge(charge) {
  charge.territoryId = null;
  charge.shade = null;
  charge.clicks = 0;
  charge.startedAt = 0;
  return charge;
}

export function chargeExpired(charge, now) {
  return charge.territoryId != null && now - charge.startedAt >= CHARGE_TIMEOUT_MS;
}

export function applyChargeClick(charge, { territoryId, shade, now, legal, claimed = false }) {
  if (claimed) {
    clearCharge(charge);
    return { status: 'cancelled', clicks: 0, needed: clicksNeeded(shade) };
  }
  if (!legal) {
    return { status: 'rejected', clicks: charge.clicks, needed: clicksNeeded(shade) };
  }

  const needed = clicksNeeded(shade);
  const timedOut = chargeExpired(charge, now);
  const switched = charge.territoryId !== territoryId || charge.shade !== shade;
  if (timedOut || switched || charge.territoryId == null) {
    clearCharge(charge);
    charge.territoryId = territoryId;
    charge.shade = shade;
    charge.clicks = 0;
    charge.startedAt = now;
  }

  charge.clicks += 1;
  if (charge.clicks >= needed) {
    const clicks = charge.clicks;
    clearCharge(charge);
    return { status: 'complete', clicks, needed };
  }
  return { status: 'progress', clicks: charge.clicks, needed };
}
