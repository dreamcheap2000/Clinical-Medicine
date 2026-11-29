'use strict';

// Offline synthetic model only; callers must not treat a supplied principal as authentication.
const transitions = Object.freeze({
  REQUEST: { from: ['DRAFT', 'REJECTED', 'CANCELLED'], to: 'REQUESTED', branch: 'origin' },
  ACKNOWLEDGE: { from: ['REQUESTED'], to: 'ACKNOWLEDGED', branch: 'destination' },
  ACCEPT: { from: ['ACKNOWLEDGED'], to: 'ACCEPTED', branch: 'destination' },
  REJECT: { from: ['REQUESTED', 'ACKNOWLEDGED'], to: 'REJECTED', branch: 'destination' },
  CANCEL: { from: ['REQUESTED', 'ACKNOWLEDGED', 'ACCEPTED', 'DEPARTED'], to: 'CANCELLED', branch: 'origin' },
  DEPART: { from: ['ACCEPTED'], to: 'DEPARTED', branch: 'origin' },
  ARRIVE: { from: ['DEPARTED'], to: 'ARRIVED', branch: 'destination' }
});
const statuses = new Set(['DRAFT', ...Object.values(transitions).map(item => item.to)]);
const reasons = new Set(['CAPACITY', 'CLINICAL_REVIEW', 'OTHER']);

function fail(code) {
  const error = new Error(code);
  error.code = code;
  throw error;
}
function exact(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length ||
      keys.some(key => !Object.prototype.hasOwnProperty.call(value, key))) fail('INVALID_INPUT');
}
function testId(value) {
  if (typeof value !== 'string' || !/^TEST-[A-Za-z0-9_-]{1,60}$/.test(value)) fail('SYNTHETIC_ID_REQUIRED');
  return value;
}
function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) fail('INVALID_TIME');
  return value;
}
function initialCase(input, recordedAt) {
  exact(input, ['caseId', 'origin', 'destination']);
  const caseId = testId(input.caseId);
  const origin = testId(input.origin);
  const destination = testId(input.destination);
  if (origin === destination) fail('BRANCHES_MUST_DIFFER');
  return { caseId, origin, destination, status: 'DRAFT', version: 0, updatedAt: timestamp(recordedAt) };
}
function validateState(state) {
  exact(state, ['caseId', 'origin', 'destination', 'status', 'version', 'updatedAt']);
  testId(state.caseId);
  testId(state.origin);
  testId(state.destination);
  if (state.origin === state.destination || !statuses.has(state.status) ||
      !Number.isSafeInteger(state.version) || state.version < 0 ||
      (state.version === 0 && state.status !== 'DRAFT')) fail('INVALID_STATE');
  timestamp(state.updatedAt);
}
function transition(state, command, principal, recordedAt) {
  validateState(state);
  exact(command, ['requestId', 'expectedVersion', 'action', 'reason']);
  testId(command.requestId);
  if (!Number.isSafeInteger(command.expectedVersion) || command.expectedVersion < 0) fail('INVALID_INPUT');
  exact(principal, ['actorId', 'branchId', 'permissions']);
  testId(principal.actorId);
  testId(principal.branchId);
  if (!Array.isArray(principal.permissions) ||
      principal.permissions.some(item => !Object.prototype.hasOwnProperty.call(transitions, item))) fail('INVALID_PRINCIPAL');
  if (typeof command.action !== 'string' || !Object.prototype.hasOwnProperty.call(transitions, command.action)) fail('INVALID_ACTION');
  const rule = transitions[command.action];
  if (!principal.permissions.includes(command.action) || principal.branchId !== state[rule.branch]) fail('FORBIDDEN');
  if (command.expectedVersion !== state.version) fail('VERSION_CONFLICT');
  if (!rule.from.includes(state.status)) fail('INVALID_TRANSITION');
  if ((command.action === 'REJECT' || command.action === 'CANCEL')
    ? !reasons.has(command.reason) : command.reason !== '') fail('INVALID_REASON');
  const time = timestamp(recordedAt);
  if (time < state.updatedAt) fail('TIME_CONFLICT');
  if (state.version === Number.MAX_SAFE_INTEGER) fail('VERSION_EXHAUSTED');
  const version = state.version + 1;
  return {
    state: { ...state, status: rule.to, version, updatedAt: time },
    event: {
      requestId: command.requestId, caseId: state.caseId, version, action: command.action,
      actorId: principal.actorId, branchId: principal.branchId, recordedAt: time, reason: command.reason
    }
  };
}

module.exports = Object.freeze({ initialCase, transition });
