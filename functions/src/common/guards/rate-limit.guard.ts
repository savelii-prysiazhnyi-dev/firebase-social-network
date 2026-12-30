import { type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerOptions,
  type ThrottlerRequest,
} from '@nestjs/throttler';
import type { Response } from 'express';
import { createHash } from 'node:crypto';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

const minute = 60_000;
const globalIpLimit = 500;
export const IpOnlyThrottle = Reflector.createDecorator<number>();

export const handlerPolicy: ThrottlerOptions = {
  ttl: minute,
  limit: context =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user?.uid
      ? 100
      : 60,
};

abstract class ApiThrottlerGuard extends ThrottlerGuard {
  protected ipOnlyLimit(context: ExecutionContext) {
    return this.reflector.getAllAndOverride(IpOnlyThrottle, [
      context.getHandler(),
      context.getClass(),
    ]);
  }

  protected override throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    // Replace any successful earlier stage's headers with the rejecting policy.
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('X-RateLimit-Limit', detail.limit);
    response.setHeader('X-RateLimit-Remaining', 0);
    response.setHeader('X-RateLimit-Reset', detail.timeToBlockExpire);
    return super.throwThrottlingException(context, detail);
  }
}

@Injectable()
export class IpThrottlerGuard extends ApiThrottlerGuard {
  protected override async handleRequest(
    props: ThrottlerRequest,
  ): Promise<boolean> {
    // Handler overrides must never change the shared pre-authentication ceiling.
    const req = props.context.switchToHttp().getRequest<AuthenticatedRequest>();
    const ip = await super.getTracker(req);
    await super.handleRequest({
      ...props,
      limit: globalIpLimit,
      ttl: minute,
      blockDuration: minute,
      getTracker: () => ip,
      generateKey: () =>
        createHash('sha256')
          .update('global-ip:' + ip)
          .digest('hex'),
    });

    const limit = this.ipOnlyLimit(props.context);
    if (limit === undefined) return true;
    return super.handleRequest({
      ...props,
      limit,
      getTracker: () => 'ip:' + ip,
    });
  }
}

@Injectable()
export class IdentityThrottlerGuard extends ApiThrottlerGuard {
  protected override shouldSkip(context: ExecutionContext): Promise<boolean> {
    return Promise.resolve(this.ipOnlyLimit(context) !== undefined);
  }

  protected override async getTracker(
    req: AuthenticatedRequest,
  ): Promise<string> {
    if (req.user?.uid) return 'uid:' + req.user.uid;
    return 'guest:' + (await super.getTracker(req));
  }
}
