export interface HotScoreInput {
  likesCount: number;
  commentsCount: number;
  dislikesCount: number;
  createdAtMs: number;
}

const DECAY_WINDOW_SECONDS = 45_000;

export function computeHotScore({
  likesCount,
  commentsCount,
  dislikesCount,
  createdAtMs,
}: HotScoreInput): number {
  const engagement = Math.max(
    1,
    likesCount + commentsCount * 2 - dislikesCount,
  );
  return Math.log10(engagement) + createdAtMs / 1000 / DECAY_WINDOW_SECONDS;
}
