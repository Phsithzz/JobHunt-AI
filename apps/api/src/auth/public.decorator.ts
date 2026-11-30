import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Opts a route out of the global JwtAuthGuard. Every other route needs a signed-in user. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
