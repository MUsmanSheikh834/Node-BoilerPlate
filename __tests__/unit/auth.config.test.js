const config = require('../../src/config/app.config');

describe('JWT config', () => {
  it('parses durations to seconds', () => {
    expect(config.durationToSeconds('7d')).toBe(604800);
    expect(config.durationToSeconds('15m')).toBe(900);
    expect(config.durationToSeconds(60)).toBe(60);
  });

  it('sign and verify options share issuer, audience and algorithm', () => {
    const { sign, verify } = config.getJwtOptions();
    expect(sign.expiresIn).toBe(`${config.getAccessTokenExpiresIn()}s`);
    expect(verify.allowedIss).toBe(sign.iss);
    expect(verify.allowedAud).toBe(sign.aud);
    expect(verify.algorithms).toEqual([sign.algorithm]);
  });
});
