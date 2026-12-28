'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listEngines } = require('../src/engines/registry');
const { getEnginePolicy, canUseEngine } = require('../src/engines/config');

test('engine catalog contains unique IDs and valid tiers', () => {
  const engines = listEngines();
  const ids = engines.map(engine => engine.id);
  assert.ok(engines.length > 0);
  assert.equal(new Set(ids).size, ids.length, 'engine IDs must be unique');
  for (const engine of engines) {
    assert.ok(Array.isArray(engine.tasks));
    assert.ok(['free-tier', 'free-software', 'paid'].includes(engine.tier));
  }
});

test('free mode is the default and paid engines stay locked', () => {
  const policy = getEnginePolicy({});
  assert.equal(policy.mode, 'free');
  assert.equal(policy.allowPaidEngines, false);
  assert.ok(policy.engines.filter(e => e.tier === 'paid').every(e => !e.enabled && e.status === 'locked'));
});

test('paid engines require both explicit environment flags', () => {
  const blocked = getEnginePolicy({ ENGINE_MODE: 'paid' });
  assert.equal(blocked.mode, 'free');
  assert.equal(blocked.allowPaidEngines, false);

  const allowed = getEnginePolicy({ ENGINE_MODE: 'paid', ALLOW_PAID_ENGINES: 'true' });
  assert.equal(allowed.mode, 'paid');
  assert.equal(allowed.allowPaidEngines, true);
  assert.ok(allowed.engines.filter(e => e.tier === 'paid').every(e => e.enabled));
});

test('canUseEngine rejects unknown IDs and protects paid engines', () => {
  assert.equal(canUseEngine('not-real', {}), false);
  assert.equal(canUseEngine('veo', {}), false);
  assert.equal(canUseEngine('veo', { ENGINE_MODE: 'paid', ALLOW_PAID_ENGINES: 'true' }), true);
  assert.equal(canUseEngine('ffmpeg-local', {}), true);
});

test('registry results are defensive copies', () => {
  const first = listEngines();
  first[0].tasks.push('corrupt');
  assert.equal(listEngines()[0].tasks.includes('corrupt'), false);
});
