'use client';

import { Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';

function copyWithFallback(url: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

interface ShareProfileButtonProps {
  username: string;
  /** Optional path to share instead of the profile URL (e.g. a yearly recap). */
  urlPath?: string;
  /** Optional native share title; defaults to the profile title. */
  shareTitle?: string;
  /** Optional accessible name; defaults to "Share <username>'s profile". */
  label?: string;
}

export function ShareProfileButton({
  username,
  urlPath,
  shareTitle,
  label,
}: ShareProfileButtonProps) {
  const { toast } = useToast();

  async function share() {
    const path = urlPath ?? `/u/${username}`;
    const url = `${window.location.origin}${path.startsWith('/') ? path : `/${path}`}`;
    const title = shareTitle ?? `@${username} on Platinum Showcase`;

    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // The user cancelled the native sheet; do not fall back to a toast.
        if ((error as { name?: string }).name === 'AbortError') return;
      }
    }

    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      copied = copyWithFallback(url);
    }

    if (copied) {
      toast({
        title: 'Link copied',
        description: url,
        variant: 'success',
      });
    } else {
      toast({
        title: 'Could not copy the link',
        description: 'Copy it manually from your browser.',
        variant: 'danger',
      });
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={share}
      aria-label={label ?? `Share ${username}'s profile`}
    >
      <Share2 className="h-4 w-4" aria-hidden />
    </Button>
  );
}
