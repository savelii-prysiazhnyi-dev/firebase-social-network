import { HttpStatus } from '@nestjs/common';

interface FirebaseLikeError {
  code?: string | number;
  message?: string;
}

export interface MappedFirebaseError {
  status: HttpStatus;
  error: string;
  message: string;
}

const FIREBASE_ERROR_MAP: Record<string, MappedFirebaseError> = {
  'auth/id-token-expired': {
    status: HttpStatus.UNAUTHORIZED,
    error: 'Unauthorized',
    message: 'Authentication token has expired',
  },
  'auth/id-token-revoked': {
    status: HttpStatus.UNAUTHORIZED,
    error: 'Unauthorized',
    message: 'Authentication token has been revoked',
  },
  'auth/argument-error': {
    status: HttpStatus.UNAUTHORIZED,
    error: 'Unauthorized',
    message: 'Invalid authentication token',
  },
  'auth/user-not-found': {
    status: HttpStatus.NOT_FOUND,
    error: 'Not Found',
    message: 'User not found',
  },
  'not-found': {
    status: HttpStatus.NOT_FOUND,
    error: 'Not Found',
    message: 'Resource not found',
  },
  'already-exists': {
    status: HttpStatus.CONFLICT,
    error: 'Conflict',
    message: 'Resource already exists',
  },
  'permission-denied': {
    status: HttpStatus.FORBIDDEN,
    error: 'Forbidden',
    message: 'Permission denied',
  },
  'invalid-argument': {
    status: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Invalid request argument',
  },
};

const GRPC_CODE_MAP: Record<number, MappedFirebaseError> = {
  3: FIREBASE_ERROR_MAP['invalid-argument'],
  5: FIREBASE_ERROR_MAP['not-found'],
  6: FIREBASE_ERROR_MAP['already-exists'],
  7: FIREBASE_ERROR_MAP['permission-denied'],
};

export function mapFirebaseError(
  exception: unknown,
): MappedFirebaseError | null {
  if (typeof exception !== 'object' || exception === null) {
    return null;
  }
  const err = exception as FirebaseLikeError;
  if (typeof err.code === 'string' && err.code in FIREBASE_ERROR_MAP) {
    return FIREBASE_ERROR_MAP[err.code];
  }
  if (typeof err.code === 'number' && err.code in GRPC_CODE_MAP) {
    return GRPC_CODE_MAP[err.code];
  }
  return null;
}
