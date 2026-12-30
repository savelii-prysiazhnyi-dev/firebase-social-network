import { it, expect } from 'vitest';
import { viewerAvatar } from './viewer-avatar';
it('uses Auth only until the profile loads, including after removal', () => {
  const google = { photoURL: 'google' };
  expect(viewerAvatar(null, null)).toBeNull();
  expect(viewerAvatar(null, google)).toBe('google');
  expect(viewerAvatar({ photoURL: null }, google)).toBeNull();
  expect(viewerAvatar({ photoURL: 'new' }, google)).toBe('new');
});
