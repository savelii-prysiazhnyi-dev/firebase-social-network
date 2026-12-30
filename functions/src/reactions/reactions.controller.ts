import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Put,
} from '@nestjs/common';
import { ApiOkResponse, ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { DocumentIdPipe } from '../common/pipes/document-id.pipe.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import {
  type ReactionMutationResponse,
  type SetReactionInput,
  setReactionSchema,
} from './dto/reaction.schemas.js';
import { ReactionsService } from './reactions.service.js';

@ApiTags('Reactions')
@ApiBearerAuth()
@Controller('posts')
export class ReactionsController {
  constructor(private readonly reactionsService: ReactionsService) {}

  @Put(':id/reaction')
  @HttpCode(HttpStatus.OK)
  setReaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', DocumentIdPipe) id: string,
    @Body({ schema: setReactionSchema }) body: SetReactionInput,
  ): Promise<ReactionMutationResponse> {
    return this.reactionsService.setReaction(user, id, body);
  }

  @Delete(':id/reaction')
  @ApiOkResponse({
    description:
      'Returns postId, null myReaction, likesCount, dislikesCount and hotScore',
  })
  @HttpCode(HttpStatus.OK)
  removeReaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', DocumentIdPipe) id: string,
  ): Promise<ReactionMutationResponse> {
    return this.reactionsService.removeReaction(user, id);
  }
}
