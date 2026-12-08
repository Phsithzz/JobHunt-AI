import { SetMetadata } from '@nestjs/common';

export const TOKEN_ALLOWED_KEY = 'tokenAllowed';

/** What a personal access token sees on any route not marked @TokenAllowed(). */
export const TOKEN_FORBIDDEN = 'This token can only read jobs and facts and add notes.';

/**
 * Lets a personal access token (an MCP server) call this route. Every other route needs the
 * signed-in session, so a leaked token can only read jobs and facts and add notes.
 */
export const TokenAllowed = () => SetMetadata(TOKEN_ALLOWED_KEY, true);
