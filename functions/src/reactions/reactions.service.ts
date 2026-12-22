import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import type {
  ReactionMutationResponse,
  SetReactionInput,
} from './dto/reaction.schemas.js';
import { ReactionsRepository } from './reactions.repository.js';

@Injectable()
export class ReactionsService {
  constructor(
    private readonly reactionsRepository: ReactionsRepository,
    private readonly realtimeService: RealtimeService,
  ) {}

  async setReaction(
    user: AuthenticatedUser,
    postId: string,
    input: SetReactionInput,
  ): Promise<ReactionMutationResponse> {
    const result = await this.reactionsRepository.setReactionTransactional(
      postId,
      user.uid,
      input.type,
    );

    if (
      result.changed &&
      result.postAuthorId &&
      result.postAuthorId !== user.uid
    ) {
      await this.realtimeService.incrementUnreadNotifications(
        result.postAuthorId,
      );
    }

    return result.response;
  }

  removeReaction(user: AuthenticatedUser, postId: string): Promise<void> {
    return this.reactionsRepository.removeReactionTransactional(
      postId,
      user.uid,
    );
  }
}
