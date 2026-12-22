import { Global, Module } from '@nestjs/common';
import { AlgoliaService } from './algolia.service.js';

@Global()
@Module({
  providers: [AlgoliaService],
  exports: [AlgoliaService],
})
export class SearchModule {}
