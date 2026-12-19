import { z } from 'zod';

export const postFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required.')
    .max(140, 'Title must be 140 characters or fewer.'),
  text: z
    .string()
    .trim()
    .min(1, 'Write something to share.')
    .max(2000, 'Post body must be 2,000 characters or fewer.'),
});

export type PostFormValues = z.infer<typeof postFormSchema>;
