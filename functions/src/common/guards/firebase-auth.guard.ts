import { deletionCollection } from '../../account-deletion/account-deletion.repository.js';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { FirebaseAdminService } from '../../firebase/firebase-admin.service.js';
import { ALLOW_UNVERIFIED_KEY } from '../decorators/allow-unverified.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type {
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../types/authenticated-user.type.js';

@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly firebase: FirebaseAdminService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractBearerToken(request.headers.authorization);

    if (isPublic) {
      if (token) {
        try {
          const decoded = await this.firebase.auth.verifyIdToken(token);
          request.user = this.toAuthenticatedUser(decoded);
        } catch {
          // Public routes ignore invalid/expired tokens and continue as anonymous.
        }
      }
      return true;
    }

    if (!token) {
      throw new UnauthorizedException('Missing Bearer token');
    }

    let decoded: DecodedIdToken;
    try {
      decoded = await this.firebase.auth.verifyIdToken(token, true);
    } catch {
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
    }

    const user = this.toAuthenticatedUser(decoded);

    const allowUnverified = this.reflector.getAllAndOverride<boolean>(
      ALLOW_UNVERIFIED_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!allowUnverified && !user.isVerified) {
      throw new ForbiddenException(
        'Account verification is required to perform this action',
      );
    }

    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) &&
      !this.reflector.get<boolean>(
        'accountDeletionRequest',
        context.getHandler(),
      )
    ) {
      const deletion = await this.firebase.firestore
        .collection(deletionCollection)
        .doc(user.uid)
        .get();
      if (deletion.exists)
        throw new ForbiddenException('Account deletion is in progress');
    }
    request.user = user;
    return true;
  }

  private extractBearerToken(header: string | undefined): string | null {
    if (!header) {
      return null;
    }
    const [scheme, value] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !value || value.trim() === '') {
      return null;
    }
    return value.trim();
  }

  private toAuthenticatedUser(decoded: DecodedIdToken): AuthenticatedUser {
    const decodedRecord = decoded as Record<string, unknown>;
    const displayName =
      typeof decodedRecord.name === 'string' ? decodedRecord.name : null;
    const photoURL =
      typeof decodedRecord.picture === 'string' ? decodedRecord.picture : null;
    const phoneNumber =
      typeof decoded.phone_number === 'string' &&
      decoded.phone_number.length > 0
        ? decoded.phone_number
        : null;
    const signInProvider = decoded.firebase?.sign_in_provider ?? null;
    const emailVerified = decoded.email_verified === true;
    const isVerified =
      emailVerified || (signInProvider === 'phone' && phoneNumber !== null);

    const authTime =
      typeof decoded.auth_time === 'number' &&
      Number.isFinite(decoded.auth_time)
        ? decoded.auth_time
        : null;

    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
      emailVerified,
      phoneNumber,
      isVerified,
      displayName,
      photoURL,
      signInProvider,
      authTime,
    };
  }
}
