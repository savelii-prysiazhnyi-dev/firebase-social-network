import { describe, expect, it, vi } from 'vitest';
import { useDebounce } from './useDebounce';

describe('useDebounce', () => {
  it('exports a function', () => {
    expect(typeof useDebounce).toBe('function');
    vi.useRealTimers();
  });
});
