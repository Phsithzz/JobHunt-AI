import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { AuthenticatedRequest } from './jwt-auth.guard';

/** The signed-in user's id, set by JwtAuthGuard. Only meaningful on routes that are not @Public(). */
export const CurrentUserId = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const { userId } = context.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!userId) throw new UnauthorizedException();
  return userId;
});
