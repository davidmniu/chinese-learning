import { useEffect, useState } from 'react';
import { getUserProfile, type AuthUser } from '../lib/supabase';

interface UserAvatarProps {
  user: AuthUser;
  size?: 'sm' | 'md';
}

export function UserAvatar({ user, size = 'sm' }: UserAvatarProps) {
  const profile = getUserProfile(user);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [profile.avatarUrl]);

  const sizeClass = size === 'md' ? 'h-10 w-10 text-xs' : 'h-7 w-7 text-[11px]';

  if (profile.avatarUrl && !imgFailed) {
    return (
      <img
        src={profile.avatarUrl}
        alt={profile.displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} shrink-0 rounded-full object-cover ring-1 ring-stone-200`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-full bg-stone-900 font-semibold text-amber-300`}
    >
      {profile.initials}
    </span>
  );
}
