const test = require('node:test');
const assert = require('node:assert/strict');
const { initialCase, transition } = require('../stroke-core/coordination.cjs');
const { createSimulation } = require('../stroke-core/simulation.cjs');

const time = '2026-01-01T10:00:00.000Z';
const create = () => initialCase({ caseId: 'TEST-case', origin: 'TEST-origin', destination: 'TEST-destination' }, time);
const sender = { actorId: 'TEST-sender', branchId: 'TEST-origin', permissions: ['REQUEST', 'CANCEL', 'DEPART'] };
const receiver = { actorId: 'TEST-receiver', branchId: 'TEST-destination', permissions: ['ACKNOWLEDGE', 'ACCEPT', 'REJECT', 'ARRIVE'] };
function act(state, action, principal, reason = '') {
  return transition(state, { requestId: 'TEST-' + action, expectedVersion: state.version, action, reason }, principal, time);
}
const throwsCode = (fn, code) => assert.throws(fn, error => error.code === code);

test('records a branch-scoped simulated request, acknowledgement, acceptance and transfer', () => {
  const original = create();
  const requested = act(original, 'REQUEST', sender);
  assert.equal(original.status, 'DRAFT');
  const acknowledged = act(requested.state, 'ACKNOWLEDGE', receiver);
  assert.equal(acknowledged.state.status, 'ACKNOWLEDGED');
  const accepted = act(acknowledged.state, 'ACCEPT', receiver);
  const departed = act(accepted.state, 'DEPART', sender);
  const arrived = act(departed.state, 'ARRIVE', receiver);
  assert.equal(arrived.state.status, 'ARRIVED');
  assert.equal(arrived.state.version, 5);
  assert.equal(arrived.event.actorId, 'TEST-receiver');
  assert.equal(arrived.event.branchId, 'TEST-destination');
});

test('rejects unauthorized branches and capabilities, stale versions and invalid sequences', () => {
  const state = create();
  throwsCode(() => act(state, 'REQUEST', receiver), 'FORBIDDEN');
  throwsCode(() => act(state, 'REQUEST', { ...sender, permissions: [] }), 'FORBIDDEN');
  const requested = act(state, 'REQUEST', sender).state;
  throwsCode(() => act(requested, 'ACCEPT', receiver), 'INVALID_TRANSITION');
  throwsCode(() => transition(requested, { requestId: 'TEST-1', expectedVersion: 0, action: 'ACKNOWLEDGE', reason: '' }, receiver, time), 'VERSION_CONFLICT');
  throwsCode(() => act(requested, 'CANCEL', receiver, 'OTHER'), 'FORBIDDEN');
  throwsCode(() => transition(requested, { requestId: 'TEST-1', expectedVersion: 1, action: 'ACKNOWLEDGE', reason: '' }, receiver, '2026-01-01T09:00:00.000Z'), 'TIME_CONFLICT');
  throwsCode(() => act({ ...requested, version: Number.MAX_SAFE_INTEGER }, 'ACKNOWLEDGE', receiver), 'VERSION_EXHAUSTED');
});

test('requires a coded reason for rejection and cancellation', () => {
  const requested = act(create(), 'REQUEST', sender).state;
  throwsCode(() => act(requested, 'REJECT', receiver), 'INVALID_REASON');
  const rejected = act(requested, 'REJECT', receiver, 'CAPACITY');
  assert.equal(rejected.event.reason, 'CAPACITY');
  assert.equal(act(rejected.state, 'REQUEST', sender).state.status, 'REQUESTED');
  throwsCode(() => act(requested, 'CANCEL', sender, 'free text'), 'INVALID_REASON');
  assert.equal(act(requested, 'CANCEL', sender, 'OTHER').state.status, 'CANCELLED');
});

test('refuses non-test identifiers, unexpected data and invalid timestamps', () => {
  throwsCode(() => initialCase({ caseId: 'case', origin: 'TEST-a', destination: 'TEST-b' }, time), 'SYNTHETIC_ID_REQUIRED');
  throwsCode(() => initialCase({ caseId: 'TEST-a', origin: 'TEST-a', destination: 'TEST-a' }, time), 'BRANCHES_MUST_DIFFER');
  throwsCode(() => initialCase({ caseId: 'TEST-a', origin: 'TEST-b', destination: 'TEST-c', extra: 'x' }, time), 'INVALID_INPUT');
  throwsCode(() => initialCase({ caseId: 'TEST-a', origin: 'TEST-b', destination: 'TEST-c' }, '2026-02-30T10:00:00.000Z'), 'INVALID_TIME');
  throwsCode(() => act(create(), 'REQUEST', { ...sender, permissions: ['REQUEST', 'ADMIN'] }), 'INVALID_PRINCIPAL');
});

test('a timed-out simulated request can be retried without a duplicate event', () => {
  const sim = createSimulation({ caseId: 'TEST-case', origin: 'TEST-origin', destination: 'TEST-destination' }, time);
  const request = { requestId: 'TEST-request', expectedVersion: 0, action: 'REQUEST', reason: '' };
  const first = sim.submit(request, sender, time);
  const replay = sim.submit({ reason: '', action: 'REQUEST', requestId: 'TEST-request', expectedVersion: 0 },
    { ...sender, permissions: ['REQUEST'] }, '2026-01-01T10:01:00.000Z');
  assert.equal(first.replayed, false);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.event, first.event);
  assert.deepEqual(replay.state, first.state);
  assert.equal(sim.history().length, 1);
  assert.equal(sim.current().version, 1);
});

test('simulated competing writes conflict; retries return original result, not a later state', () => {
  const sim = createSimulation({ caseId: 'TEST-case', origin: 'TEST-origin', destination: 'TEST-destination' }, time);
  const request = { requestId: 'TEST-request', expectedVersion: 0, action: 'REQUEST', reason: '' };
  sim.submit(request, sender, time);
  const acknowledge = { requestId: 'TEST-ack', expectedVersion: 1, action: 'ACKNOWLEDGE', reason: '' };
  sim.submit(acknowledge, receiver, time);
  throwsCode(() => sim.submit({ requestId: 'TEST-reject', expectedVersion: 1, action: 'REJECT', reason: 'CAPACITY' }, receiver, time), 'VERSION_CONFLICT');
  assert.equal(sim.submit(request, sender, time).state.status, 'REQUESTED');
  assert.equal(sim.current().status, 'ACKNOWLEDGED');
  assert.equal(sim.history().length, 2);
});

test('conflicting retry IDs, revoked permissions and invalid retries do not mutate history', () => {
  const sim = createSimulation({ caseId: 'TEST-case', origin: 'TEST-origin', destination: 'TEST-destination' }, time);
  const request = { requestId: 'TEST-request', expectedVersion: 0, action: 'REQUEST', reason: '' };
  sim.submit(request, sender, time);
  throwsCode(() => sim.submit({ ...request, action: 'CANCEL', reason: 'OTHER' }, sender, time), 'REQUEST_ID_CONFLICT');
  throwsCode(() => sim.submit(request, { ...sender, actorId: 'TEST-another' }, time), 'REQUEST_ID_CONFLICT');
  throwsCode(() => sim.submit(request, { ...sender, permissions: [] }, time), 'FORBIDDEN');
  throwsCode(() => sim.submit({ ...request, extra: true }, sender, time), 'INVALID_INPUT');
  throwsCode(() => sim.submit(request, sender, 'bad-time'), 'INVALID_TIME');
  assert.equal(sim.history().length, 1);
  assert.equal(sim.current().version, 1);
});

test('returned simulation state and history cannot mutate the stored simulation', () => {
  const sim = createSimulation({ caseId: 'TEST-case', origin: 'TEST-origin', destination: 'TEST-destination' }, time);
  const request = { requestId: 'TEST-request', expectedVersion: 0, action: 'REQUEST', reason: '' };
  const output = sim.submit(request, sender, time);
  output.state.status = 'ARRIVED';
  output.event.action = 'ARRIVE';
  sim.current().version = 100;
  sim.history()[0].reason = 'altered';
  assert.equal(sim.current().status, 'REQUESTED');
  assert.equal(sim.current().version, 1);
  assert.equal(sim.history()[0].action, 'REQUEST');
  assert.equal(sim.submit(request, sender, time).event.reason, '');
});
