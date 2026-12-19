import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import type {
  ReactionMutationResponse,
  SetReactionInput,
} from './dto/reaction.schemas.js';
import { ReactionsRepository } from './reactions.repository.js';

@Injectable()
export class ReactionsService {
  constructor(private readonly reactionsRepository: ReactionsRepository) {}

  setReaction(
    user: AuthenticatedUser,
    postId: string,
    input: SetReactionInput,
  ): Promise<ReactionMutationResponse> {
    return this.reactionsRepository.setReactionTransactional(
      postId,
      user.uid,
      input.type,
    );
  }

  removeReaction(user: AuthenticatedUser, postId: string): Promise<void> {
    return this.reactionsRepository.removeReactionTransactional(
      postId,
      user.uid,
    );
  }
}
