import { SetMetadata } from '@nestjs/common';

export const ALLOW_UNVERIFIED_KEY = 'allowUnverified';
export const AllowUnverified = (): ReturnType<typeof SetMetadata> =>
  SetMetadata(ALLOW_UNVERIFIED_KEY, true);
