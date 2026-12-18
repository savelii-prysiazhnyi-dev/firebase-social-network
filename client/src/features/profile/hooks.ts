import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MY_PROFILE_QUERY_KEY } from '../auth/AuthContext';
import { getPublicProfile, updateMyProfile } from './api';
import type { UpdateProfileInput } from './types';

export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateProfileInput) => updateMyProfile(input),
    onSuccess: updated => {
      queryClient.setQueryData([...MY_PROFILE_QUERY_KEY, updated.uid], updated);
      void queryClient.invalidateQueries({ queryKey: ['users', updated.uid] });
    },
  });
}

export function usePublicProfile(uid: string | undefined) {
  return useQuery({
    queryKey: ['users', uid],
    queryFn: () => {
      if (!uid) {
        throw new Error('User ID is required');
      }
      return getPublicProfile(uid);
    },
    enabled: Boolean(uid),
  });
}
