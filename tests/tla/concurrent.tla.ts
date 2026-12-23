// One library instance. The operation semaphore spans the whole scan/enrichment request.
// The DB semaphore spans a transaction, including rollback, but is free while scanning/requesting.
// Airport and addon values encode a snapshot version, flight is an independent record.
let gate = 'free';
let transaction = false;
let savedPath = 1;
let pathRead = 0;
let committed = 1;
let addons = 1;
let airports = 1;
let flight = false;
let savedFlight = false;
let observedTornRead = false;
let wrongSource = false;

export function begin(kind: 'scan' | 'enrich') {
  if (gate !== 'free') {
    return;
  }
  gate = kind;
  pathRead = savedPath;
}

export function changePath(to: 1 | 2) {
  if (gate !== 'free') {
    return;
  }
  savedPath = to;
}

export function saveFlight() {
  if (transaction) {
    return;
  }
  flight = true;
  savedFlight = true;
}

export function stage() {
  if (gate === 'free' || transaction) {
    return;
  }
  transaction = true;
  if (gate === 'scan') {
    addons = pathRead;
  }
}

export function readInventory() {
  if (gate !== 'free' || transaction) {
    return;
  }
  if (addons !== airports || addons !== committed) {
    observedTornRead = true;
  }
}

export function fail() {
  if (gate === 'free') {
    return;
  }
  if (transaction) {
    addons = committed;
    airports = committed;
  }
  gate = 'free';
  transaction = false;
  pathRead = 0;
}

export function commit() {
  if (!transaction) {
    return;
  }
  if (pathRead !== savedPath) {
    wrongSource = true;
  }
  if (gate === 'scan') {
    airports = pathRead;
    committed = pathRead;
  }
  transaction = false;
  pathRead = 0;
  gate = 'free';
}

export const consistentInventory = () =>
  !observedTornRead && (transaction || (addons === airports && addons === committed));

export const stableSource = () => !wrongSource;
export const scanKeepsLog = () => !savedFlight || flight;
