'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { AlertTriangle, Loader2, MailCheck, Trash2 } from 'lucide-react';
import {
  deleteAccount,
  requestAccountDelete,
} from '@/app/settings/actions';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/shared/password-input';
import { FarewellTrophyIllustration } from '@/components/shared/auth-illustrations';
import { Label } from '@/components/ui/label';

interface DeleteAccountProps {
  username: string;
  email: string;
  /** Google-only accounts have no password, so they confirm by email instead. */
  hasPassword: boolean;
  /** When on, the password step-up also asks for a TOTP/recovery code. */
  twoFactorEnabled: boolean;
}

interface DeletedAccount {
  platinumCount: number;
  receiptSent: boolean;
}

// The farewell stays on screen long enough to be read before home takes
// over. Without the trophy animation (reduced motion) the wait is shorter.
const FAREWELL_MS = 5000;
const FAREWELL_REDUCED_MS = 2000;

function farewellMessage(platinumCount: number): string {
  if (platinumCount === 0) {
    return 'Your account and every uploaded image are gone. Take care, trophy hunter.';
  }
  if (platinumCount === 1) {
    return 'Your account and its platinum are gone. Take care, trophy hunter.';
  }
  return `Your account and its ${platinumCount} platinums are gone. Take care, trophy hunter.`;
}

export function DeleteAccount({
  username,
  email,
  hasPassword,
  twoFactorEnabled,
}: DeleteAccountProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [confirmUsername, setConfirmUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState<DeletedAccount | null>(null);
  const leavingRef = useRef(false);

  const leave = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    router.replace('/');
    router.refresh();
  }, [router]);

  useEffect(() => {
    if (!deleted) return;
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const timer = window.setTimeout(
      leave,
      reduced ? FAREWELL_REDUCED_MS : FAREWELL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [deleted, leave]);

  // While the deletion runs and while the farewell is showing, the dialog must
  // stay put: Escape and outside closers are ignored so nobody can abandon an
  // irreversible action half-way or cut the goodbye short by accident.
  function handleOpenChange(next: boolean) {
    if (!next && (deleting || deleted)) return;
    setOpen(next);
    if (!next) {
      setConfirmUsername('');
      setPassword('');
      setOtp('');
      setSentTo(null);
    }
  }

  function handleDelete() {
    const formData = new FormData();
    formData.set('confirmUsername', confirmUsername);
    formData.set('password', password);
    if (twoFactorEnabled) formData.set('otp', otp.trim());

    setDeleting(true);
    startTransition(async () => {
      const result = await deleteAccount(formData);
      if (!result.success) {
        setDeleting(false);
        toast({
          title: 'Account not deleted',
          description: result.error,
          variant: 'danger',
        });
        return;
      }

      // Clear the session cookie without navigating: a full reload would wipe
      // the farewell. The client transition to home happens from leave().
      void signOut({ redirect: false }).catch(() => undefined);
      setDeleted({
        platinumCount: result.platinumCount,
        receiptSent: result.receiptSent,
      });
    });
  }

  const canSubmit = hasPassword
    ? confirmUsername === username &&
      password.length > 0 &&
      (!twoFactorEnabled || otp.trim().length > 0) &&
      !isPending
    : confirmUsername === username && !isPending;

  function handleRequestLink() {
    const formData = new FormData();
    formData.set('confirmUsername', confirmUsername);

    startTransition(async () => {
      const result = await requestAccountDelete(formData);
      if (!result.success) {
        toast({
          title: 'Confirmation not sent',
          description: result.error,
          variant: 'danger',
        });
        return;
      }

      setSentTo(result.email);
      toast({
        title: 'Check your email',
        description: `We sent a confirmation link to ${result.email}. It expires in 30 minutes.`,
        variant: 'success',
      });
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger asChild>
        <Button variant="destructive" className="w-fit">
          <Trash2 className="h-4 w-4" />
          Delete account
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-[28rem]">
        {deleted ? (
          <>
            <div
              className="space-y-4 text-center"
              role="status"
              aria-live="polite"
            >
              <FarewellTrophyIllustration className="h-40 w-40" />
              <AlertDialogHeader className="space-y-2 text-center sm:text-center">
                <AlertDialogTitle>Account deleted</AlertDialogTitle>
                <AlertDialogDescription>
                  {farewellMessage(deleted.platinumCount)}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {deleted.receiptSent && (
                <p className="text-xs text-muted-foreground">
                  We sent a confirmation email to <strong>{email}</strong>.
                </p>
              )}
            </div>
            <AlertDialogFooter className="sm:justify-center">
              <Button type="button" onClick={leave} autoFocus>
                Back to home
              </Button>
            </AlertDialogFooter>
          </>
        ) : deleting ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <Loader2
                  className="h-5 w-5 animate-spin text-muted-foreground"
                  aria-hidden
                />
                Deleting your account…
              </AlertDialogTitle>
              <AlertDialogDescription>
                Removing your platinums and images. This takes a moment.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <Button type="button" variant="destructive" disabled>
                <Loader2 className="h-4 w-4 animate-spin" />
                Deleting…
              </Button>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle
                  className="h-5 w-5 text-destructive"
                  aria-hidden
                />
                Delete your account?
              </AlertDialogTitle>
              <AlertDialogDescription>
                This cannot be undone. Your profile, platinums and uploaded
                images are removed, and frozen Hall of Fame rows stop linking to
                them.
              </AlertDialogDescription>
            </AlertDialogHeader>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="delete-confirm">
                  Type <span className="font-semibold">{username}</span> to
                  confirm
                </Label>
                <Input
                  id="delete-confirm"
                  value={confirmUsername}
                  onChange={(event) => setConfirmUsername(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>

              {hasPassword ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="delete-password">Your password</Label>
                    <PasswordInput
                      id="delete-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="current-password"
                    />
                  </div>
                  {twoFactorEnabled && (
                    <div className="space-y-2">
                      <Label htmlFor="delete-otp">Authentication code</Label>
                      <Input
                        id="delete-otp"
                        value={otp}
                        onChange={(event) => setOtp(event.target.value)}
                        inputMode="text"
                        autoComplete="one-time-code"
                        placeholder="123456 or recovery code"
                      />
                      <p className="text-xs text-muted-foreground">
                        Required because two-factor authentication is on.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    Your account signs in with Google and has no password. We
                    will email a single-use confirmation link to your verified
                    address; nothing is deleted until you open it.
                  </p>
                  {sentTo && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="rounded-lg border border-emerald-600/30 bg-emerald-600/10 px-4 py-3 text-sm text-emerald-700"
                    >
                      Confirmation sent to <strong>{sentTo}</strong>. Open the
                      link to finish. It expires in 30 minutes.
                    </p>
                  )}
                </div>
              )}
            </div>

            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
              {hasPassword ? (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={handleDelete}
                  disabled={!canSubmit}
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  Delete forever
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={handleRequestLink}
                  disabled={!canSubmit}
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MailCheck className="h-4 w-4" />
                  )}
                  {sentTo ? 'Resend link' : 'Email confirmation link'}
                </Button>
              )}
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
