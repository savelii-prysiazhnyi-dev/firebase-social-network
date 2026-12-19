import { describe, expect, it } from 'vitest';
import { changePasswordSchema, editProfileSchema } from './schemas';

describe('profile form schemas', () => {
  it('validates profile edits and trims whitespace', () => {
    const result = editProfileSchema.safeParse({
      firstName: '  Ada ',
      lastName: ' Lovelace ',
      bio: '  Computing pioneer ',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        firstName: 'Ada',
        lastName: 'Lovelace',
        bio: 'Computing pioneer',
      });
    }
  });

  it('rejects weak new password in changePasswordSchema', () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: 'old-password',
      newPassword: '12345',
    });
    expect(result.success).toBe(false);
  });
});
