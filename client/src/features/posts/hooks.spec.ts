import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeedPosts, useMyPosts, usePost, useUserPosts } from './hooks';

interface CapturedQuery {
  queryKey: readonly unknown[];
  enabled: boolean;
  queryFn: (context: {
    pageParam: string | null;
    signal: AbortSignal;
  }) => Promise<unknown>;
}

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  query: vi.fn<(options: CapturedQuery) => void>(),
  listPosts: vi.fn(),
  listMyPosts: vi.fn(),
  listUserPosts: vi.fn(),
  getPost: vi.fn(),
}));

vi.mock('../auth/hooks', () => ({ useAuth: mocks.auth }));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: vi.fn(),
  useInfiniteQuery: mocks.query,
  useQuery: mocks.query,
}));
vi.mock('./api', () => ({
  listPosts: mocks.listPosts,
  listMyPosts: mocks.listMyPosts,
  listUserPosts: mocks.listUserPosts,
  getPost: mocks.getPost,
}));

function QueryProbe() {
  useFeedPosts('latest', '  search ');
  useMyPosts('alice');
  useUserPosts('alice');
  usePost('post-1');
  return null;
}

function renderQueries() {
  mocks.query.mockClear();
  renderToString(createElement(QueryProbe));
  return mocks.query.mock.calls.map(([options]) => options);
}

describe('viewer-dependent post queries', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(['relevant', 'hot', 'latest'] as const)(
    'isolates %s search pages and sends the same order on continuation',
    async sort => {
      mocks.auth.mockReturnValue({ firebaseUser: null, isAuthLoading: false });
      function Probe() {
        useFeedPosts(sort, ' query ');
        return null;
      }
      renderToString(createElement(Probe));
      const options = mocks.query.mock.calls[0][0];
      expect(options.queryKey).toEqual([
        'posts',
        null,
        'feed',
        sort,
        'query',
        20,
      ]);
      const signal = new AbortController().signal;
      await options.queryFn({ pageParam: 'next', signal });
      expect(mocks.listPosts).toHaveBeenCalledWith(
        { q: 'query', searchSort: sort, limit: 20, cursor: 'next' },
        { signal, headers: { Authorization: false } },
      );
    },
  );
  it('keeps Latest for whitespace-only searches', () => {
    mocks.auth.mockReturnValue({ firebaseUser: null, isAuthLoading: false });
    function Probe() {
      useFeedPosts('latest', '  ');
      return null;
    }
    renderToString(createElement(Probe));
    expect(mocks.query.mock.calls[0][0].queryKey).toEqual([
      'posts',
      null,
      'feed',
      'latest',
      '',
      20,
    ]);
  });
  it('waits for auth restoration and enables the correct viewer queries', () => {
    mocks.auth.mockReturnValue({ firebaseUser: null, isAuthLoading: true });
    expect(renderQueries().map(query => query.enabled)).toEqual([
      false,
      false,
      false,
      false,
    ]);

    mocks.auth.mockReturnValue({
      firebaseUser: { uid: 'alice' },
      isAuthLoading: false,
    });
    const alice = renderQueries();
    expect(alice.map(query => query.enabled)).toEqual([true, true, true, true]);
    expect(alice[0].queryKey).toEqual([
      'posts',
      'alice',
      'feed',
      'latest',
      'search',
      20,
    ]);

    mocks.auth.mockReturnValue({ firebaseUser: null, isAuthLoading: false });
    const guest = renderQueries();
    expect(guest.map(query => query.enabled)).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect(guest.map(query => query.queryKey[1])).toEqual([
      null,
      null,
      null,
      null,
    ]);

    mocks.auth.mockReturnValue({
      firebaseUser: { uid: 'bob' },
      isAuthLoading: false,
    });
    const bob = renderQueries();
    expect(bob.map(query => query.enabled)).toEqual([true, false, true, true]);
    expect(bob.map(query => query.queryKey[1])).toEqual([
      'bob',
      'bob',
      'bob',
      'bob',
    ]);
  });

  it('binds requests to their cache viewer even when auth changes before dispatch', async () => {
    const getIdToken = vi.fn().mockResolvedValue('alice-token');
    mocks.auth.mockReturnValue({
      firebaseUser: { uid: 'alice', getIdToken },
      isAuthLoading: false,
    });
    const alice = renderQueries();
    mocks.auth.mockReturnValue({ firebaseUser: null, isAuthLoading: false });
    const guest = renderQueries();
    const signal = new AbortController().signal;
    const context = { pageParam: null, signal };

    await alice[0].queryFn(context);
    expect(mocks.listPosts).toHaveBeenLastCalledWith(
      { searchSort: 'latest', limit: 20, cursor: undefined, q: 'search' },
      { signal, headers: { Authorization: 'Bearer alice-token' } },
    );
    await guest[0].queryFn(context);
    expect(mocks.listPosts).toHaveBeenLastCalledWith(
      { searchSort: 'latest', limit: 20, cursor: undefined, q: 'search' },
      { signal, headers: { Authorization: false } },
    );
  });
});
