'use strict';

const { listEngines } = require('./registry');

function isTrue(value) {
  return typeof value === 'string' && value.toLowerCase() === 'true';
}

function getEnginePolicy(env = process.env) {
  // Paid engines remain disabled unless BOTH flags are explicitly enabled.
  const allowPaid = isTrue(env.ALLOW_PAID_ENGINES);
  const requestedMode = env.ENGINE_MODE === 'paid' ? 'paid' : 'free';
  const mode = requestedMode === 'paid' && allowPaid ? 'paid' : 'free';

  return {
    mode,
    allowPaidEngines: allowPaid && mode === 'paid',
    engines: listEngines().map(engine => {
      const paid = engine.tier === 'paid';
      return {
        ...engine,
        enabled: !paid || (allowPaid && mode === 'paid'),
        status: paid && !(allowPaid && mode === 'paid') ? 'locked' : engine.status
      };
    })
  };
}

function canUseEngine(engineId, env = process.env) {
  const engine = listEngines().find(item => item.id === engineId);
  if (!engine) return false;
  if (engine.tier !== 'paid') return true;
  return isTrue(env.ALLOW_PAID_ENGINES) && env.ENGINE_MODE === 'paid';
}

module.exports = { getEnginePolicy, canUseEngine };
