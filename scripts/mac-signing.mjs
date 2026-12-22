import assert from 'node:assert/strict';

export function macSigning(env) {
  const identity = env.MACOS_CERT_SHA1?.toUpperCase();
  if (
    !identity &&
    env.MACOS_RELEASE !== 'true' &&
    !env.CSC_LINK &&
    !env.CSC_KEY_PASSWORD
  ) {
    return {identity: '-'};
  }
  assert.match(
    identity ?? '',
    /^[A-F0-9]{40}$/,
    'Set MACOS_CERT_SHA1 to the 40-digit signing certificate fingerprint'
  );
  return {
    identity,
    requirement: `identifier "com.nsdeschenes.flightsimthings" and certificate leaf = H"${identity}"`,
  };
}
