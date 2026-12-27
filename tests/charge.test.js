import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARGE_TIMEOUT_MS,
  applyChargeClick,
  chargeExpired,
  clearCharge,
  clicksNeeded,
  createCharge,
} from '../shared/charge.js';

describe('multi-click shade charging', () => {
  it('needs N clicks for shade N', () => {
    assert.equal(clicksNeeded(0), 1);
    assert.equal(clicksNeeded(1), 2);
    assert.equal(clicksNeeded(2), 3);
    assert.equal(clicksNeeded(3), 4);
    assert.equal(clicksNeeded(4), 5);
  });

  it('locks shade 1 in on the first click', () => {
    const charge = createCharge();
    const result = applyChargeClick(charge, { territoryId: 4, shade: 0, now: 1000, legal: true });
    assert.equal(result.status, 'complete');
    assert.equal(charge.territoryId, null);
  });

  it('requires four clicks for shade 4 and tracks progress', () => {
    const charge = createCharge();
    for (let click = 1; click <= 3; click++) {
      const result = applyChargeClick(charge, { territoryId: 7, shade: 3, now: 1000 + click, legal: true });
      assert.equal(result.status, 'progress');
      assert.equal(result.clicks, click);
      assert.equal(result.needed, 4);
    }
    const done = applyChargeClick(charge, { territoryId: 7, shade: 3, now: 1010, legal: true });
    assert.equal(done.status, 'complete');
  });

  it('rejects an illegal shade on the first click', () => {
    const charge = createCharge();
    const result = applyChargeClick(charge, { territoryId: 2, shade: 3, now: 50, legal: false });
    assert.equal(result.status, 'rejected');
    assert.equal(charge.territoryId, null);
    assert.equal(charge.clicks, 0);
  });

  it('resets unfinished progress after about 2 seconds', () => {
    const charge = createCharge();
    applyChargeClick(charge, { territoryId: 1, shade: 3, now: 0, legal: true });
    applyChargeClick(charge, { territoryId: 1, shade: 3, now: 200, legal: true });
    assert.equal(charge.clicks, 2);
    assert.equal(chargeExpired(charge, CHARGE_TIMEOUT_MS), true);
    const restarted = applyChargeClick(charge, {
      territoryId: 1,
      shade: 3,
      now: CHARGE_TIMEOUT_MS,
      legal: true,
    });
    assert.equal(restarted.status, 'progress');
    assert.equal(restarted.clicks, 1);
  });

  it('resets when switching tile or shade, and cancels if the tile is claimed', () => {
    const charge = createCharge();
    applyChargeClick(charge, { territoryId: 1, shade: 2, now: 10, legal: true });
    const switched = applyChargeClick(charge, { territoryId: 2, shade: 2, now: 20, legal: true });
    assert.equal(switched.clicks, 1);
    assert.equal(charge.territoryId, 2);
    const shadeSwitch = applyChargeClick(charge, { territoryId: 2, shade: 1, now: 30, legal: true });
    assert.equal(shadeSwitch.clicks, 1);
    const cancelled = applyChargeClick(charge, {
      territoryId: 2,
      shade: 1,
      now: 40,
      legal: true,
      claimed: true,
    });
    assert.equal(cancelled.status, 'cancelled');
    clearCharge(charge);
    assert.equal(charge.clicks, 0);
  });
});
