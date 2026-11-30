'use strict';

const coordination = require('./coordination.cjs');

// Single-process synthetic simulation only; this is not durable or authenticated.
function createSimulation(input, recordedAt) {
  let state = coordination.initialCase(input, recordedAt);
  const requests = new Map();
  const events = [];
  const copy = value => structuredClone(value);

  function submit(command, principal, time) {
    const previous = command && requests.get(command.requestId);
    if (previous) {
      const sameRequest = command.expectedVersion === previous.command.expectedVersion &&
        command.action === previous.command.action && command.reason === previous.command.reason &&
        principal && principal.actorId === previous.actorId && principal.branchId === previous.branchId;
      if (!sameRequest) {
        const error = new Error('REQUEST_ID_CONFLICT');
        error.code = 'REQUEST_ID_CONFLICT';
        throw error;
      }
      coordination.transition(previous.before, command, principal, time);
      return { replayed: true, ...copy(previous.result) };
    }

    const result = coordination.transition(state, command, principal, time);
    requests.set(command.requestId, {
      command: copy(command), actorId: principal.actorId, branchId: principal.branchId,
      before: copy(state), result: copy(result)
    });
    state = copy(result.state);
    events.push(copy(result.event));
    return { replayed: false, ...copy(result) };
  }

  return Object.freeze({
    submit,
    current: () => copy(state),
    history: () => copy(events)
  });
}

module.exports = Object.freeze({ createSimulation });
