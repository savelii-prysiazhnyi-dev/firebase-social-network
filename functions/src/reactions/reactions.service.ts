import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import { NotificationsService } from '../realtime/notifications.service.js';
import { AlgoliaService } from '../search/algolia.service.js';
import type {
  ReactionMutationResponse,
  SetReactionInput,
} from './dto/reaction.schemas.js';
import { ReactionsRepository } from './reactions.repository.js';

@Injectable()
export class ReactionsService {
  constructor(
    private readonly reactionsRepository: ReactionsRepository,
    private readonly notificationsService: NotificationsService,
    private readonly algoliaService: AlgoliaService,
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

    if (result.changed) {
      const tasks: Promise<void>[] = [
        this.algoliaService.partialUpdateHotScore(
          postId,
          result.response.hotScore,
        ),
      ];
      if (result.postAuthorId && result.postAuthorId !== user.uid) {
        tasks.push(
          this.notificationsService.notify({
            recipientUid: result.postAuthorId,
            actorId: user.uid,
            type: input.type,
            postId,
            postTitle: result.postTitle,
          }),
        );
      }
      await Promise.all(tasks);
    }

    return result.response;
  }

  async removeReaction(
    user: AuthenticatedUser,
    postId: string,
  ): Promise<ReactionMutationResponse> {
    const { response, changed } =
      await this.reactionsRepository.setReactionTransactional(
        postId,
        user.uid,
        null,
      );
    if (changed)
      await this.algoliaService.partialUpdateHotScore(
        postId,
        response.hotScore,
      );
    return response;
  }
}
