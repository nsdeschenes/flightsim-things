export function text(value: unknown) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';
}

export function estimate(value: unknown) {
  const digits = text(value);
  return digits ? Number(digits) : null;
}

export function duration(value: unknown) {
  const clock = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(text(value));
  return clock
    ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
    : estimate(value);
}
