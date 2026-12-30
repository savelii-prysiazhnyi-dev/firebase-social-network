import { zodResolver } from '@hookform/resolvers/zod';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { Modal } from '../../../components/ui/Modal';
import { TextAreaField, TextField } from '../../../components/ui/TextField';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/hooks';
import { useUpdatePost } from '../hooks';
import {
  uploadPostPhoto,
  validatePostPhotoFile,
} from '../lib/post-photo-upload';
import { type PostFormValues, postFormSchema } from '../schemas';
import type { Post } from '../types';

interface EditPostModalProps {
  post: Post | null;
  onClose: () => void;
}

export function EditPostModal({ post, onClose }: EditPostModalProps) {
  const { firebaseUser, requireVerifiedAuth } = useAuth();
  const updatePost = useUpdatePost();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<PostFormValues>({
    resolver: zodResolver(postFormSchema),
    defaultValues: { title: '', text: '' },
  });

  const textValue = useWatch({ control: form.control, name: 'text' }) ?? '';

  useEffect(() => {
    if (post) {
      form.reset({ title: post.title, text: post.text });
      setNewPhotoFile(null);
      setRemoveExistingPhoto(false);
      setSubmitError(null);
      setPreviewUrl(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  }, [post, form]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handlePhotoSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const check = validatePostPhotoFile(file);
    if (!check.ok) {
      setSubmitError(check.error);
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSubmitError(null);
    setNewPhotoFile(file);
    setRemoveExistingPhoto(false);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemovePhoto = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setNewPhotoFile(null);
    setRemoveExistingPhoto(true);
  };

  const onSubmit = async (values: PostFormValues) => {
    if (
      !post ||
      !firebaseUser ||
      post.authorId !== firebaseUser.uid ||
      !requireVerifiedAuth()
    )
      return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      let photoPatch: {
        photoURL?: string | null;
        photoStoragePath?: string | null;
      } = {};

      if (newPhotoFile) {
        const uploaded = await uploadPostPhoto(
          firebaseUser.uid,
          post.id,
          newPhotoFile,
        );
        photoPatch = {
          photoURL: uploaded.photoURL,
          photoStoragePath: uploaded.photoStoragePath,
        };
      } else if (removeExistingPhoto) {
        photoPatch = { photoURL: null, photoStoragePath: null };
      }

      await updatePost.mutateAsync({
        viewerUid: firebaseUser.uid,
        postId: post.id,
        input: {
          title: values.title,
          text: values.text,
          ...photoPatch,
        },
      });
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Could not update post. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const activePhotoUrl =
    previewUrl ?? (removeExistingPhoto ? null : (post?.photoURL ?? null));

  return (
    <Modal
      open={Boolean(post)}
      onClose={submitting ? undefined : onClose}
      titleId="edit-post-title"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 id="edit-post-title" className="text-[17px] font-semibold">
          Edit post
        </h2>
        <button
          type="button"
          disabled={submitting}
          onClick={onClose}
          aria-label="Close"
          className="-mr-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-bg-hover hover:text-text-primary disabled:opacity-50"
        >
          <Icon name="x" size={16} />
        </button>
      </div>

      <form
        noValidate
        onSubmit={e => void form.handleSubmit(onSubmit)(e)}
        className="space-y-3.5"
      >
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <TextField
          label="Title"
          maxLength={140}
          error={form.formState.errors.title?.message}
          {...form.register('title')}
        />

        <TextAreaField
          label="Body"
          rows={4}
          maxLength={2000}
          hint={`${textValue.length}/2000`}
          error={form.formState.errors.text?.message}
          {...form.register('text')}
        />

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="sr-only"
            tabIndex={-1}
            aria-label="Upload post photo"
            onChange={handlePhotoSelect}
          />
          {activePhotoUrl && (
            <div className="relative mb-2.5 overflow-hidden rounded-lg border border-border-subtle bg-bg-elevated">
              <img
                src={activePhotoUrl}
                alt="Post photo preview"
                className="max-h-56 w-full object-cover"
              />
              <button
                type="button"
                onClick={handleRemovePhoto}
                aria-label="Remove photo"
                className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white transition-colors hover:bg-black"
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          )}
          <Button
            size="sm"
            disabled={submitting}
            icon={<Icon name="image" size={14} />}
            onClick={() => fileInputRef.current?.click()}
          >
            {activePhotoUrl ? 'Replace photo' : 'Add photo'}
          </Button>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}
