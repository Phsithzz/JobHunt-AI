import { ConfigError, readConfig } from './config';

describe('readConfig', () => {
  it('a missing token is a ConfigError', () => {
    expect(() => readConfig({})).toThrow(ConfigError);
    expect(() => readConfig({ JOBHUNT_TOKEN: '  ' })).toThrow(
      'Set JOBHUNT_TOKEN to a token from the Connect Claude page.',
    );
  });

  it('the url defaults to http://localhost:3000', () => {
    expect(readConfig({ JOBHUNT_TOKEN: 'jh_x' })).toEqual({
      token: 'jh_x',
      apiUrl: 'http://localhost:3000',
    });
  });

  it('strips a trailing slash from the url', () => {
    expect(
      readConfig({ JOBHUNT_TOKEN: 'jh_x', JOBHUNT_API_URL: 'http://192.168.1.5:3000/' }).apiUrl,
    ).toBe('http://192.168.1.5:3000');
  });
});
