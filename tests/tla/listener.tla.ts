// preload.ts. Two unique request IDs. Status 0=startable, 1=pending, 2=resolved, 3=rejected.
let states = [0, 0];
let listening = [false, false];
let wrongDelivery = false;

export function start(id: 0 | 1) {
  if (states[id] !== 0) {
    return;
  }
  states[id] = 1;
  listening[id] = true;
}

export function deliver(id: 0 | 1 | 2, checked: -1 | 0 | 1 | 2, total: 0 | 1 | 2) {
  let recipient = -1;
  for (const listener of [0, 1]) {
    if (
      listening[listener] &&
      listener === id &&
      checked >= 0 &&
      total > 0 &&
      checked <= total
    ) {
      recipient = listener;
    }
  }
  const pending = states[id] === 1;
  const valid = total > 0 && checked >= 0 && checked <= total;
  wrongDelivery = recipient !== (pending && valid ? id : -1);
}

export function settle(id: 0 | 1, ok: boolean) {
  if (states[id] !== 1) {
    return;
  }
  states[id] = ok ? 2 : 3;
  listening[id] = false;
}

export const onlyToPending = () => !wrongDelivery;
export const noListenerLeak = () =>
  listening.every((on, id) => on === (states[id] === 1));
