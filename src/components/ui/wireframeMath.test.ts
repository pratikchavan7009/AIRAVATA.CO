import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPercent,
  computeTowerFloorStates,
  computeWorkforceNodeStates,
} from './wireframeMath';

test('clampPercent safely bounds out-of-range and non-finite inputs', () => {
  assert.equal(clampPercent(-15), 0);
  assert.equal(clampPercent(145), 100);
  assert.equal(clampPercent(42.5), 42.5);
  assert.equal(clampPercent(Number.NaN), 0);
});

test('computeTowerFloorStates maps certified, pending, and idle floor zones accurately', () => {
  const states = computeTowerFloorStates(6, 50, 33, false);
  assert.equal(states.length, 6);
  assert.deepEqual(states, [
    'certified',
    'certified',
    'certified',
    'pending',
    'pending',
    'idle',
  ]);
});

test('computeTowerFloorStates flags frontier floor when alertFlag is active', () => {
  const states = computeTowerFloorStates(6, 50, 33, true);
  assert.equal(states.includes('alert'), true);
  assert.equal(states[4], 'alert');
});

test('computeWorkforceNodeStates returns all idle when counts are zero', () => {
  const nodes = computeWorkforceNodeStates(8, 0, 0, 0);
  assert.equal(nodes.length, 8);
  assert.ok(nodes.every((n) => n === 'idle'));
});

test('computeWorkforceNodeStates preserves exact node count and represents all non-zero statuses', () => {
  const nodes = computeWorkforceNodeStates(12, 18, 3, 2);
  assert.equal(nodes.length, 12);
  assert.ok(nodes.includes('present'));
  assert.ok(nodes.includes('ot'));
  assert.ok(nodes.includes('absent'));
});
