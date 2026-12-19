import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';

export const DOCUMENT_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidDocumentId(value: unknown): value is string {
  return typeof value === 'string' && DOCUMENT_ID_REGEX.test(value);
}

@Injectable()
export class DocumentIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isValidDocumentId(value)) {
      throw new BadRequestException('Invalid resource identifier');
    }
    return value;
  }
}
