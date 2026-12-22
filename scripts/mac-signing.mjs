import assert from 'node:assert/strict';

export function macSigning(env) {
  const team = env.APPLE_TEAM_ID;
  if (!team && env.MACOS_RELEASE !== 'true' && !env.CSC_LINK && !env.CSC_KEY_PASSWORD) {
    return {identity: '-'};
  }
  assert.match(team ?? '', /^[A-Z0-9]{10}$/, 'Set APPLE_TEAM_ID to the Apple Team ID');
  return {
    identity: `(${team})`,
    requirement: [
      'anchor apple generic',
      'identifier "com.nsdeschenes.flightsimthings"',
      'certificate 1[field.1.2.840.113635.100.6.2.6] exists',
      'certificate leaf[field.1.2.840.113635.100.6.1.13] exists',
      `certificate leaf[subject.OU] = "${team}"`,
    ].join(' and '),
  };
}
