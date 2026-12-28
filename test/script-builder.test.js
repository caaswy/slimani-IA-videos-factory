'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildProductionScript } = require('../src/engines/script-builder');

test('builds an English storyboard from validated AI analysis', () => {
  const script = buildProductionScript({
    title: 'A valley',
    summary: 'A river runs through a valley.',
    narrationText: 'Discover this remarkable valley.',
    scenes: [{ visualDescription: 'Wide valley', imagePrompt: 'Original cinematic aerial valley' }]
  });
  assert.equal(script.language, 'en');
  assert.equal(script.storyboard.length, 1);
  assert.equal(script.storyboard[0].durationSeconds, 5);
  assert.equal(script.approvalRequired, true);
  assert.match(script.sourceFootagePolicy, /analysis only/);
});

test('rejects missing narration and missing original image prompts', () => {
  assert.throws(() => buildProductionScript({ scenes: [] }), /narration/);
  assert.throws(() => buildProductionScript({ narrationText: 'Hello', scenes: [{}] }), /image prompt/);
});

test('rejects narration and image prompts larger than provider limits', () => {
  assert.throws(() => buildProductionScript({
    narrationText: 'x'.repeat(12001),
    scenes: [{ imagePrompt: 'An original scene' }]
  }), /12000 characters/);
  assert.throws(() => buildProductionScript({
    narrationText: 'A short narration',
    scenes: [{ imagePrompt: 'x'.repeat(4001) }]
  }), /4000 characters/);
});
