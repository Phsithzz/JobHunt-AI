import { JobHuntApiError } from './jobhunt-api';

export type ToolErrorResult = { content: [{ type: 'text'; text: string }]; isError: true };

const INVALID_TOKEN =
  'The JobHunt token is invalid or revoked. Create a new one on the Connect Claude page.';

/** The text Claude reads when a call fails: a tool error, never a crash of the server. */
export function errorText(error: unknown, apiUrl: string): string {
  if (!(error instanceof JobHuntApiError)) {
    return error instanceof Error ? error.message : 'Something went wrong.';
  }
  switch (error.kind) {
    case 'unauthorized':
      return INVALID_TOKEN;
    case 'not-found':
      return 'No job with that id.';
    case 'unreachable':
      return `JobHunt is not running at ${apiUrl}.`;
    default:
      return error.message; // 400 and 403 carry the api's own message
  }
}

export function toolError(error: unknown, apiUrl: string): ToolErrorResult {
  return { content: [{ type: 'text', text: errorText(error, apiUrl) }], isError: true };
}
