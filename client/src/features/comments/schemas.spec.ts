import { describe, expect, it } from 'vitest';
import { commentFormSchema } from './schemas';

describe('commentFormSchema', () => {
  it('trims valid comments', () => {
    const res = commentFormSchema.safeParse({ text: '  Great post!  ' });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.text).toBe('Great post!');
    }
  });

  it('rejects empty or oversized comments', () => {
    expect(commentFormSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(
      commentFormSchema.safeParse({ text: 'x'.repeat(1001) }).success,
    ).toBe(false);
  });
});
