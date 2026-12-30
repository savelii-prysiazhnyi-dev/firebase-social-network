import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCreateComment } from '../comments/hooks';
import { createComment, updateComment, deleteComment } from '../comments/api';
import { apiClient } from '../../lib/api';
import { removePostReaction, setPostReaction } from '../reactions/api';
import { createPost, deletePost, updatePost } from './api';
import { useTogglePostReaction } from '../reactions/hooks';
import type { Post } from './types';

const firebase = vi.hoisted(() => ({
  auth: {
    currentUser: null as {
      uid: string;
      getIdToken: () => Promise<string>;
    } | null,
    authStateReady: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../lib/firebase', () => firebase);
vi.mock('../auth/hooks', () => ({ useAuth: vi.fn() }));

const operations = [
  {
    name: 'comment',
    run: () => createComment('post-1', { text: 'text' }, 'alice'),
  },
  {
    name: 'edit comment',
    run: () => updateComment('post-1', 'id', { text: 'edit' }, 'alice'),
  },
  { name: 'delete comment', run: () => deleteComment('post-1', 'id', 'alice') },
  {
    name: 'create',
    run: () => createPost({ title: 'Title', text: 'Text' }, 'alice'),
  },
  {
    name: 'update',
    run: () => updatePost('post-1', { title: 'Edited' }, 'alice'),
  },
  { name: 'delete', run: () => deletePost('post-1', 'alice') },
  {
    name: 'set reaction',
    run: () => setPostReaction('post-1', 'like', 'alice'),
  },
  { name: 'remove reaction', run: () => removePostReaction('post-1', 'alice') },
];

describe('post mutation identity', () => {
  const originalAdapter = apiClient.defaults.adapter;
  const adapter = vi
    .fn()
    .mockImplementation((config: InternalAxiosRequestConfig) =>
      Promise.resolve({
        data: {},
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }),
    );

  beforeEach(() => {
    adapter.mockClear();
    apiClient.defaults.adapter = adapter;
    firebase.auth.currentUser = {
      uid: 'alice',
      getIdToken: vi.fn().mockResolvedValue('alice-token'),
    };
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    firebase.auth.currentUser = null;
  });

  it.each(operations)(
    'authorizes $name as its initiating user',
    async ({ run }) => {
      await run();
      expect(adapter).toHaveBeenCalledTimes(1);
      const config = adapter.mock.calls[0]?.[0] as InternalAxiosRequestConfig;
      expect(config.headers.get('Authorization')).toBe('Bearer alice-token');
    },
  );

  it.each(operations)(
    'rejects $name if the initiating user has switched before dispatch',
    async ({ run }) => {
      const otherToken = vi.fn().mockResolvedValue('bob-token');
      firebase.auth.currentUser = { uid: 'bob', getIdToken: otherToken };

      await expect(run()).rejects.toMatchObject({ statusCode: 401 });
      expect(otherToken).not.toHaveBeenCalled();
      expect(adapter).not.toHaveBeenCalled();
    },
  );

  it.each(operations)(
    'rejects $name if auth switches during token retrieval',
    async ({ run }) => {
      let deliverToken!: (token: string) => void;
      const pendingToken = new Promise<string>(resolve => {
        deliverToken = resolve;
      });
      firebase.auth.currentUser = {
        uid: 'alice',
        getIdToken: () => pendingToken,
      };
      const pending = run();

      const otherToken = vi.fn().mockResolvedValue('bob-token');
      firebase.auth.currentUser = { uid: 'bob', getIdToken: otherToken };
      deliverToken('alice-token');

      await expect(pending).rejects.toMatchObject({ statusCode: 401 });
      expect(otherToken).not.toHaveBeenCalled();
      expect(adapter).not.toHaveBeenCalled();
    },
  );

  it('keeps a legacy comment write successful if its follow-up read fails', async () => {
    const client = new QueryClient();
    let mutation: ReturnType<typeof useCreateComment> | undefined;
    function Probe() {
      mutation = useCreateComment('post-1');
      return null;
    }
    renderToString(
      createElement(QueryClientProvider, { client }, createElement(Probe)),
    );
    if (!mutation) throw new Error('Missing hook');
    adapter
      .mockResolvedValueOnce({ status: 201, data: { id: 'comment-1' } })
      .mockRejectedValueOnce(new Error('offline'));
    await expect(
      mutation.mutateAsync({ viewerUid: 'alice', input: { text: 'hello' } }),
    ).resolves.toBeUndefined();
    expect(adapter).toHaveBeenCalledTimes(2);
    expect(adapter).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: 'get', url: '/posts/post-1' }),
    );
    client.clear();
  });
  it('rolls back the initiating viewer only when a reaction fails after a switch', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const alice: Post = {
      id: 'post-1',
      authorId: 'alice',
      author: { uid: 'alice', displayName: 'Alice', photoURL: null },
      title: 'Title',
      text: 'Text',
      photoURL: null,
      photoStoragePath: null,
      likesCount: 0,
      dislikesCount: 1,
      commentsCount: 0,
      hotScore: 0,
      myReaction: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const bob: Post = { ...alice, myReaction: 'dislike' };
    const aliceKey = ['posts', 'alice', 'detail', alice.id];
    const bobKey = ['posts', 'bob', 'detail', bob.id];
    client.setQueryData(aliceKey, alice);
    client.setQueryData(bobKey, bob);
    let mutation: ReturnType<typeof useTogglePostReaction> | undefined;
    function Probe() {
      mutation = useTogglePostReaction();
      return null;
    }
    renderToString(
      createElement(QueryClientProvider, { client }, createElement(Probe)),
    );
    if (!mutation) throw new Error('Mutation hook did not render');

    const started = vi.fn();
    let deliverToken!: (token: string) => void;
    firebase.auth.currentUser = {
      uid: 'alice',
      getIdToken: () => {
        started();
        return new Promise<string>(resolve => {
          deliverToken = resolve;
        });
      },
    };
    const pending = mutation.mutateAsync({
      post: alice,
      clicked: 'like',
      viewerUid: 'alice',
    });
    // Wait until the optimistic update has run and token acquisition has started.
    await vi.waitFor(() => expect(started).toHaveBeenCalled());
    expect(client.getQueryData<Post>(aliceKey)?.myReaction).toBe('like');
    expect(client.getQueryData(bobKey)).toEqual(bob);
    firebase.auth.currentUser = {
      uid: 'bob',
      getIdToken: vi.fn().mockResolvedValue('bob-token'),
    };
    deliverToken('alice-token');
    await expect(pending).rejects.toMatchObject({ statusCode: 401 });
    expect(client.getQueryData(aliceKey)).toEqual(alice);
    expect(client.getQueryData(bobKey)).toEqual(bob);
    expect(adapter).not.toHaveBeenCalled();
    client.clear();
  });
});
