import {
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirebaseAdminService } from '../../firebase/firebase-admin.service.js';
import { ALLOW_UNVERIFIED_KEY } from '../decorators/allow-unverified.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';
import { FirebaseAuthGuard } from './firebase-auth.guard.js';

function createContext(
  request: Partial<AuthenticatedRequest>,
): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => class TestController {},
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('FirebaseAuthGuard', () => {
  let verifyIdToken: ReturnType<typeof vi.fn>;
  let getAllAndOverride: ReturnType<typeof vi.fn>;
  let guard: FirebaseAuthGuard;

  beforeEach(() => {
    verifyIdToken = vi.fn();
    getAllAndOverride = vi.fn().mockReturnValue(false);

    const reflector = {
      getAllAndOverride,
    } as unknown as Reflector;

    const firebase = {
      auth: { verifyIdToken },
    } as unknown as FirebaseAdminService;

    guard = new FirebaseAuthGuard(reflector, firebase);
  });

  it('allows @Public() routes without an Authorization header', async () => {
    getAllAndOverride.mockImplementation(
      (key: string) => key === IS_PUBLIC_KEY,
    );
    const req: Partial<AuthenticatedRequest> = { headers: {} };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('attaches request.user on @Public() routes when a valid Bearer token is provided', async () => {
    getAllAndOverride.mockImplementation(
      (key: string) => key === IS_PUBLIC_KEY,
    );
    verifyIdToken.mockResolvedValue({
      uid: 'u1',
      email: 'alice@example.com',
      email_verified: true,
      name: 'Alice',
      picture: 'https://example.com/a.jpg',
      firebase: { sign_in_provider: 'google.com' },
    });

    const req: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer valid-token' },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(verifyIdToken).toHaveBeenCalledWith('valid-token');
    expect(req.user).toEqual({
      uid: 'u1',
      email: 'alice@example.com',
      emailVerified: true,
      phoneNumber: null,
      isVerified: true,
      displayName: 'Alice',
      photoURL: 'https://example.com/a.jpg',
      signInProvider: 'google.com',
      authTime: null,
    });
  });

  it('ignores invalid tokens on @Public() routes', async () => {
    getAllAndOverride.mockImplementation(
      (key: string) => key === IS_PUBLIC_KEY,
    );
    verifyIdToken.mockRejectedValue(new Error('invalid token'));
    const req: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer bad-token' },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });

  it('rejects protected routes with 401 when Authorization header is missing', async () => {
    const req: Partial<AuthenticatedRequest> = { headers: {} };

    await expect(guard.canActivate(createContext(req))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects protected routes with 401 when token verification fails', async () => {
    verifyIdToken.mockRejectedValue(new Error('auth/id-token-expired'));
    const req: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer expired-token' },
    };

    await expect(guard.canActivate(createContext(req))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects protected routes with 403 when email is not verified', async () => {
    verifyIdToken.mockResolvedValue({
      uid: 'u2',
      email: 'unverified@example.com',
      email_verified: false,
      firebase: { sign_in_provider: 'password' },
    });

    const req: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer unverified-token' },
    };

    await expect(guard.canActivate(createContext(req))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows unverified users on @AllowUnverified() routes', async () => {
    getAllAndOverride.mockImplementation(
      (key: string) => key === ALLOW_UNVERIFIED_KEY,
    );
    verifyIdToken.mockResolvedValue({
      uid: 'u2',
      email: 'unverified@example.com',
      email_verified: false,
      firebase: { sign_in_provider: 'password' },
    });

    const req: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer unverified-token' },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.user?.uid).toBe('u2');
    expect(req.user?.emailVerified).toBe(false);
  });

  it('allows verified users on protected routes and attaches request.user', async () => {
    verifyIdToken.mockResolvedValue({
      uid: 'u3',
      email: 'bob@example.com',
      email_verified: true,
      name: 'Bob Smith',
      firebase: { sign_in_provider: 'password' },
    });

    const req: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer verified-token' },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(verifyIdToken).toHaveBeenCalledWith('verified-token', true);
    expect(req.user).toEqual({
      uid: 'u3',
      email: 'bob@example.com',
      emailVerified: true,
      phoneNumber: null,
      isVerified: true,
      displayName: 'Bob Smith',
      photoURL: null,
      signInProvider: 'password',
      authTime: null,
    });
  });

  it('allows phone-verified users on protected routes and attaches request.user', async () => {
    verifyIdToken.mockResolvedValue({
      uid: 'u-phone',
      phone_number: '+16505551234',
      firebase: { sign_in_provider: 'phone' },
    });

    const req: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer phone-token' },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(verifyIdToken).toHaveBeenCalledWith('phone-token', true);
    expect(req.user).toEqual({
      uid: 'u-phone',
      email: null,
      emailVerified: false,
      phoneNumber: '+16505551234',
      isVerified: true,
      displayName: null,
      photoURL: null,
      signInProvider: 'phone',
      authTime: null,
    });
  });

  it('rejects phone provider tokens missing phone_number with 403', async () => {
    verifyIdToken.mockResolvedValue({
      uid: 'u-phone-bad',
      firebase: { sign_in_provider: 'phone' },
    });

    const req: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer bad-phone-token' },
    };

    await expect(guard.canActivate(createContext(req))).rejects.toThrow(
      ForbiddenException,
    );
  });
});
