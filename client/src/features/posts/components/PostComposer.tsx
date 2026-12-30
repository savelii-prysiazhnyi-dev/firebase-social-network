import { viewerAvatar } from '../../auth/viewer-avatar';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ChangeEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Alert } from '../../../components/ui/Alert';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/hooks';
import { useCreatePost } from '../hooks';
import {
  uploadPostPhoto,
  validatePostPhotoFile,
} from '../lib/post-photo-upload';
import { type PostFormValues, postFormSchema } from '../schemas';

interface PostComposerProps {
  onCreated?: () => void;
  titleInputRef?: RefObject<HTMLInputElement | null>;
}

export function PostComposer({ onCreated, titleInputRef }: PostComposerProps) {
  const { firebaseUser, profile, isVerified, requireVerifiedAuth } = useAuth();
  const createPost = useCreatePost();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<PostFormValues>({
    resolver: zodResolver(postFormSchema),
    defaultValues: { title: '', text: '' },
  });

  const textValue = useWatch({ control: form.control, name: 'text' }) ?? '';

  useEffect(() => {
    return () => {
      if (photoPreview) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const clearPhoto = () => {
    if (photoPreview) {
      URL.revokeObjectURL(photoPreview);
    }
    setPhotoFile(null);
    setPhotoPreview(null);
  };

  const handlePhotoSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const check = validatePostPhotoFile(file);
    if (!check.ok) {
      setSubmitError(check.error);
      return;
    }

    if (photoPreview) {
      URL.revokeObjectURL(photoPreview);
    }
    setSubmitError(null);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const onSubmit = async (values: PostFormValues) => {
    if (!requireVerifiedAuth('Sign in to publish a post') || !firebaseUser) {
      return;
    }

    setSubmitError(null);
    setSubmitting(true);
    try {
      let postId: string | undefined;
      let photoURL: string | null = null;
      let photoStoragePath: string | null = null;

      if (photoFile) {
        postId = crypto.randomUUID();
        const uploaded = await uploadPostPhoto(
          firebaseUser.uid,
          postId,
          photoFile,
        );
        photoURL = uploaded.photoURL;
        photoStoragePath = uploaded.photoStoragePath;
      }

      await createPost.mutateAsync({
        viewerUid: firebaseUser.uid,
        input: {
          ...(postId ? { id: postId } : {}),
          title: values.title,
          text: values.text,
          photoURL,
          photoStoragePath,
        },
      });

      onCreated?.();
      form.reset();
      clearPhoto();
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Could not publish post. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!firebaseUser || !isVerified) {
    return null;
  }

  const displayName =
    profile?.displayName || firebaseUser.displayName || 'Account';
  const titleReg = form.register('title');

  return (
    <section aria-label="Create a post" className="surface mb-5 p-4 sm:p-5">
      <form
        noValidate
        onSubmit={e => void form.handleSubmit(onSubmit)(e)}
        className="space-y-3"
      >
        <div className="flex items-start gap-3">
          <Avatar
            src={viewerAvatar(profile, firebaseUser)}
            name={displayName}
            size="sm"
            className="mt-1"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <input
                type="text"
                placeholder="Post title"
                aria-label="Post title"
                maxLength={140}
                aria-invalid={form.formState.errors.title ? true : undefined}
                className="w-full rounded-lg border border-transparent bg-transparent px-1 py-1 text-[15px] font-semibold text-text-primary placeholder:text-text-muted focus:border-border-subtle focus:bg-bg-elevated/60 focus:px-2.5 focus:outline-none"
                {...titleReg}
                ref={el => {
                  titleReg.ref(el);
                  if (titleInputRef) {
                    titleInputRef.current = el;
                  }
                }}
              />
              {form.formState.errors.title && (
                <p role="alert" className="mt-1 px-1 text-xs text-red-300">
                  {form.formState.errors.title.message}
                </p>
              )}
            </div>

            <div>
              <textarea
                rows={3}
                maxLength={2000}
                placeholder="What's on your mind?"
                aria-label="Post body"
                aria-invalid={form.formState.errors.text ? true : undefined}
                className="w-full resize-none rounded-lg border border-transparent bg-transparent px-1 py-1 text-sm leading-relaxed text-text-primary placeholder:text-text-muted focus:border-border-subtle focus:bg-bg-elevated/60 focus:px-2.5 focus:outline-none"
                {...form.register('text')}
              />
              {form.formState.errors.text && (
                <p role="alert" className="mt-1 px-1 text-xs text-red-300">
                  {form.formState.errors.text.message}
                </p>
              )}
            </div>

            {photoPreview && (
              <div className="relative overflow-hidden rounded-lg border border-border-subtle bg-bg-elevated">
                <img
                  src={photoPreview}
                  alt="Selected post attachment preview"
                  className="max-h-72 w-full object-cover"
                />
                <button
                  type="button"
                  onClick={clearPhoto}
                  aria-label="Remove attached photo"
                  className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white transition-colors hover:bg-black"
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            )}
          </div>
        </div>

        {submitError && <Alert variant="error">{submitError}</Alert>}

        <div className="flex items-center justify-between border-t border-border-subtle pt-3">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              tabIndex={-1}
              aria-label="Attach photo to post"
              onChange={handlePhotoSelect}
            />
            <Button
              size="sm"
              variant="ghost"
              disabled={submitting}
              icon={<Icon name="image" size={15} />}
              onClick={() => fileInputRef.current?.click()}
            >
              {photoFile ? 'Change photo' : 'Photo'}
            </Button>
            <span className="text-xs text-text-muted">
              {textValue.length}/2000
            </span>
          </div>

          <Button
            type="submit"
            size="sm"
            variant="primary"
            loading={submitting}
          >
            Post
          </Button>
        </div>
      </form>
    </section>
  );
}
