/** What the server needs to reach JobHunt: a personal access token and where the app runs. */
export type Config = { token: string; apiUrl: string };

/** A setup mistake: printed to stderr before the server exits. */
export class ConfigError extends Error {}

export const DEFAULT_API_URL = 'http://localhost:3000';

/** Reads JOBHUNT_TOKEN (required) and JOBHUNT_API_URL (the web app's origin) from the environment. */
export function readConfig(env: NodeJS.ProcessEnv): Config {
  const token = env.JOBHUNT_TOKEN?.trim();
  if (!token) throw new ConfigError('Set JOBHUNT_TOKEN to a token from the Connect Claude page.');
  const apiUrl = (env.JOBHUNT_API_URL?.trim() || DEFAULT_API_URL).replace(/\/+$/, '');
  return { token, apiUrl };
}
