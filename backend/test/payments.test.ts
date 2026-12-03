import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { priceTiers, quote } from '../src/services/payments.js';

describe('Buy SMS pricing', () => {
  it('defaults to one tier at TZS 18', () => {
    assert.deepEqual(priceTiers(''), [{ min_sms: 1, price_tzs: 18 }]);
    assert.deepEqual(quote(2000, priceTiers('')), { sms: 2000, price_per_sms_tzs: 18, amount_tzs: 36000, credit_tzs: 36000, bonus_tzs: 0 });
  });

  it('volume tiers lower the price and add the difference as bonus credit', () => {
    const tiers = priceTiers('10000:16, 2000:17');
    assert.deepEqual(tiers.map((t) => t.min_sms), [1, 2000, 10000]);
    assert.equal(quote(500, tiers).amount_tzs, 9000);
    const q = quote(10000, tiers);
    assert.equal(q.amount_tzs, 160000);
    assert.equal(q.credit_tzs, 180000);
    assert.equal(q.bonus_tzs, 20000);
  });

  it('ignores malformed tiers', () => {
    assert.deepEqual(priceTiers('abc,0:5,100:-1'), [{ min_sms: 1, price_tzs: 18 }]);
  });
});
