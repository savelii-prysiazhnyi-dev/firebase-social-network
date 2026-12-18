import {
  createParamDecorator,
  type ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../types/authenticated-user.type.js';

export const CurrentUser = createParamDecorator(
  (
    data: { optional?: boolean } | undefined,
    ctx: ExecutionContext,
  ): AuthenticatedUser | undefined => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      if (data?.optional) {
        return undefined;
      }
      throw new UnauthorizedException('Authentication required');
    }
    return request.user;
  },
);
