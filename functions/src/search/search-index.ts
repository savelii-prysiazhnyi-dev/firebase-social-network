export const searchSorts = ['relevant', 'hot', 'latest'] as const;
export type SearchSort = (typeof searchSorts)[number];

export function searchIndices(primary: string): Record<SearchSort, string> {
  return {
    relevant: primary,
    hot: primary + '_trending',
    latest: primary + '_latest',
  };
}
