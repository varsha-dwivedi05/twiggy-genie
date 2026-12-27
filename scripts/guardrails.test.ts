import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkDiet,
  checkAllergens,
  checkRestaurantOpen,
  checkBudget,
  checkHighValue,
} from '../lib/guardrails';

describe('guardrails: checkDiet', () => {
  it('allows veg dish for veg user', () => {
    assert.equal(checkDiet({ diet: 'veg' }, { vegType: 'veg', jainFriendly: false }), null);
  });

  it('rejects nonveg and egg dishes for veg user', () => {
    assert.equal(checkDiet({ diet: 'veg' }, { vegType: 'nonveg', jainFriendly: false })?.code, 'DIET_VIOLATION');
    assert.equal(checkDiet({ diet: 'veg' }, { vegType: 'egg', jainFriendly: false })?.code, 'DIET_VIOLATION');
  });

  it('rejects non-jain veg dish for jain user', () => {
    assert.equal(checkDiet({ diet: 'jain' }, { vegType: 'veg', jainFriendly: false })?.code, 'DIET_VIOLATION');
    assert.equal(checkDiet({ diet: 'jain' }, { vegType: 'veg', jainFriendly: true }), null);
  });

  it('allows egg dish for eggetarian user but rejects nonveg', () => {
    assert.equal(checkDiet({ diet: 'eggetarian' }, { vegType: 'egg', jainFriendly: false }), null);
    assert.equal(checkDiet({ diet: 'eggetarian' }, { vegType: 'nonveg', jainFriendly: false })?.code, 'DIET_VIOLATION');
  });

  it('allows all dishes for nonveg user', () => {
    assert.equal(checkDiet({ diet: 'nonveg' }, { vegType: 'nonveg', jainFriendly: false }), null);
  });
});

describe('guardrails: checkAllergens', () => {
  it('matches allergens case-insensitively with whitespace trimming', () => {
    const err = checkAllergens({ allergens: [' Peanut '] }, { allergens: ['peanut'] });
    assert.equal(err?.code, 'ALLERGEN_VIOLATION');
    assert.equal(err?.details?.allergen, 'peanut');
  });

  it('allows dish with no overlapping allergens', () => {
    assert.equal(checkAllergens({ allergens: ['peanut', 'shellfish'] }, { allergens: ['dairy'] }), null);
    assert.equal(checkAllergens({ allergens: [] }, { allergens: ['peanut'] }), null);
  });
});

describe('guardrails: checkRestaurantOpen', () => {
  it('allows open restaurant and rejects closed restaurant', () => {
    assert.equal(checkRestaurantOpen({ isOpen: true }), null);
    assert.equal(checkRestaurantOpen({ isOpen: false })?.code, 'RESTAURANT_CLOSED');
  });
});

describe('guardrails: checkBudget', () => {
  it('allows total equal to budget and rejects total above budget', () => {
    assert.equal(checkBudget({ budget: 500 }, 500), null);
    assert.equal(checkBudget({ budget: 500 }, 501)?.code, 'BUDGET_EXCEEDED');
  });
});

describe('guardrails: checkHighValue', () => {
  it('requires ack above 2000 INR only', () => {
    assert.equal(checkHighValue(2000), null);
    assert.equal(checkHighValue(2001)?.code, 'HIGH_VALUE_ACK_REQUIRED');
  });
});
