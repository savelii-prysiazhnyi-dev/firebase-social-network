import { viewerAvatar } from '../../auth/viewer-avatar';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert } from '../../../components/ui/Alert';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/hooks';
import { useTypingBroadcast } from '../../realtime/hooks';
import { useCreateComment } from '../hooks';
import { type CommentFormValues, commentFormSchema } from '../schemas';

interface CommentComposerProps {
  postId: string;
  parentCommentId?: string | null;
  placeholder?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  onCancel?: () => void;
  onSuccess?: () => void;
}

export function CommentComposer({
  postId,
  parentCommentId = null,
  placeholder = 'Write a comment...',
  submitLabel = 'Comment',
  autoFocus = false,
  onCancel,
  onSuccess,
}: CommentComposerProps) {
  const { firebaseUser, profile, isVerified, requireVerifiedAuth } = useAuth();
  const createComment = useCreateComment(postId);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<CommentFormValues>({
    resolver: zodResolver(commentFormSchema),
    defaultValues: { text: '' },
  });

  const signedIn = Boolean(firebaseUser && isVerified);
  const displayName =
    profile?.displayName || firebaseUser?.displayName || 'Account';
  const { notifyTyping, stopTyping } = useTypingBroadcast(
    postId,
    firebaseUser?.uid ?? null,
    signedIn,
    displayName,
  );
  const textRegister = form.register('text');

  const onSubmit = async (values: CommentFormValues) => {
    if (
      !requireVerifiedAuth('Sign in to join the conversation') ||
      !firebaseUser
    )
      return;
    setSubmitError(null);
    try {
      stopTyping();
      await createComment.mutateAsync({
        viewerUid: firebaseUser.uid,
        input: {
          text: values.text,
          parentCommentId,
        },
      });
      form.reset();
      onSuccess?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Could not post comment. Please try again.');
      }
    }
  };

  if (!signedIn) {
    return (
      <button
        type="button"
        onClick={() => requireVerifiedAuth('Sign in to join the conversation')}
        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3.5 py-2.5 text-left text-sm text-text-muted transition-colors hover:border-border-strong hover:text-text-secondary"
      >
        Sign in to write a comment...
      </button>
    );
  }

  return (
    <form
      noValidate
      onSubmit={e => void form.handleSubmit(onSubmit)(e)}
      className="space-y-2.5"
    >
      <div className="flex items-start gap-2.5">
        <Avatar
          src={viewerAvatar(profile, firebaseUser)}
          name={displayName}
          size="sm"
          className="mt-1"
        />
        <div className="min-w-0 flex-1">
          <textarea
            rows={parentCommentId ? 2 : 3}
            maxLength={1000}
            autoFocus={autoFocus}
            placeholder={placeholder}
            aria-label={parentCommentId ? 'Write a reply' : 'Write a comment'}
            aria-invalid={form.formState.errors.text ? true : undefined}
            className="w-full resize-none rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-sm leading-relaxed text-text-primary placeholder:text-text-muted transition-colors hover:border-border-strong focus:border-accent-primary/60 focus:ring-3 focus:ring-accent-primary/15 focus:outline-none"
            {...textRegister}
            onChange={e => {
              void textRegister.onChange(e);
              if (e.target.value.trim().length > 0) {
                notifyTyping();
              } else {
                stopTyping();
              }
            }}
            onBlur={e => {
              void textRegister.onBlur(e);
              stopTyping();
            }}
          />
          {form.formState.errors.text && (
            <p role="alert" className="mt-1 text-xs text-red-300">
              {form.formState.errors.text.message}
            </p>
          )}
        </div>
      </div>

      {submitError && <Alert variant="error">{submitError}</Alert>}

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button
            size="sm"
            variant="ghost"
            disabled={createComment.isPending}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          size="sm"
          variant="primary"
          loading={createComment.isPending}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
