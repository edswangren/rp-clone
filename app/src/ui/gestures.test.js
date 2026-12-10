import test from 'node:test';
import assert from 'node:assert/strict';
import { scrollsSheet, shouldDismiss, startsPull } from './gestures.js';

test('shouldDismiss: far enough or a flick, never upward', () => {
  assert.equal(shouldDismiss(0, 100, 600), false);
  assert.equal(shouldDismiss(-50, 100, 600), false);
  assert.equal(shouldDismiss(121, 2000, 600), true); // past 120px
  assert.equal(shouldDismiss(119, 2000, 600), false); // slow and short
  assert.equal(shouldDismiss(70, 2000, 200), true); // past a third of a short sheet
  assert.equal(shouldDismiss(60, 50, 600), true); // flick
  assert.equal(shouldDismiss(20, 5, 600), false); // too small to be a flick
  assert.equal(shouldDismiss(30, 0, 600), true); // zero duration counts as 1ms
});

test('startsPull: mostly upward past 8px', () => {
  assert.equal(startsPull(0, -9), true);
  assert.equal(startsPull(0, -8), false);
  assert.equal(startsPull(0, 20), false); // down
  assert.equal(startsPull(15, -10), false); // more sideways than up
  assert.equal(startsPull(-5, -10), true);
});

test('scrollsSheet: only moves the sheet can scroll', () => {
  // too short to scroll: nothing scrolls it
  assert.equal(scrollsSheet(10, 0, 500, 500), false);
  assert.equal(scrollsSheet(-10, 0, 500, 500), false);
  assert.equal(scrollsSheet(0, 0, 501, 500), false); // within a pixel of rounding
  // scrollable, at the top
  assert.equal(scrollsSheet(10, 0, 900, 500), false); // finger down at the top
  assert.equal(scrollsSheet(-10, 0, 900, 500), true);
  // in the middle
  assert.equal(scrollsSheet(10, 200, 900, 500), true);
  assert.equal(scrollsSheet(-10, 200, 900, 500), true);
  // at the bottom
  assert.equal(scrollsSheet(-10, 400, 900, 500), false);
  assert.equal(scrollsSheet(10, 400, 900, 500), true);
  assert.equal(scrollsSheet(0, 200, 900, 500), true);
});
