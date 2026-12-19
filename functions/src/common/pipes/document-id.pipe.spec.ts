import { BadRequestException } from '@nestjs/common';
import { DocumentIdPipe, isValidDocumentId } from './document-id.pipe.js';

describe('DocumentIdPipe', () => {
  const pipe = new DocumentIdPipe();

  it('accepts valid single-segment Firestore document IDs', () => {
    expect(pipe.transform('abc123_DEF-456')).toBe('abc123_DEF-456');
    expect(isValidDocumentId('uid_123')).toBe(true);
  });

  it.each([
    '',
    '.',
    '..',
    'post1/comments/comment1',
    'post1/reactions/uid2',
    'has space',
    'a'.repeat(129),
  ])('rejects invalid identifier %j', invalid => {
    expect(() => pipe.transform(invalid)).toThrow(BadRequestException);
  });
});
