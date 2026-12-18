import { HttpStatus } from '@nestjs/common';
import { mapFirebaseError } from './firestore-exception.filter.js';

describe('mapFirebaseError', () => {
  it('maps Firebase Auth expired token error to 401', () => {
    const mapped = mapFirebaseError({ code: 'auth/id-token-expired' });
    expect(mapped?.status).toBe(HttpStatus.UNAUTHORIZED);
  });

  it('maps gRPC NOT_FOUND (5) to 404', () => {
    const mapped = mapFirebaseError({ code: 5 });
    expect(mapped?.status).toBe(HttpStatus.NOT_FOUND);
  });

  it('maps gRPC ALREADY_EXISTS (6) to 409', () => {
    const mapped = mapFirebaseError({ code: 6 });
    expect(mapped?.status).toBe(HttpStatus.CONFLICT);
  });

  it('returns null for unknown errors', () => {
    expect(mapFirebaseError(new Error('unexpected'))).toBeNull();
  });
});
