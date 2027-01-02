'use client';

import { useEffect, useState, useTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import {
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  CircleAlert,
  Crown,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Mail,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { checkUsernameAvailability } from '@/app/register/actions';
import {
  changePassword,
  requestEmailChange,
  updateNotificationPreferences,
  updateProfile,
  updateUsername,
} from '@/app/settings/actions';
import { useAuth } from '@/hooks/use-auth';
import { fireProfileCompleteConfetti } from '@/lib/celebrate';
import { announceSessionRefresh } from '@/lib/session-events';
import { useToast } from '@/hooks/use-toast';
import { AvatarField } from '@/components/settings/avatar-field';
import { DeleteAccount } from '@/components/settings/delete-account';
import { PasswordInput } from '@/components/shared/password-input';
import { PasswordRules } from '@/components/shared/password-rules';
import { ProfileCompletion } from '@/components/shared/profile-completion';
import { ResendVerificationButton } from '@/components/settings/resend-verification-button';
import { TwoFactorSettings } from '@/components/settings/two-factor-settings';
import { PushSettings } from '@/components/settings/push-settings';
import { InstallAppRow } from '@/components/shared/install-app-button';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  BIO_MAX_LENGTH,
  BIO_PROBLEM_MESSAGE,
  bioProblem,
} from '@/lib/bio';
import { passwordPolicyError } from '@/lib/password';
import { nextPlan, planConfig, uploadsRemaining } from '@/lib/plans';
import {
  formatUsernameChangeDate,
  nextUsernameChangeAt,
  usernameCooldownStatus,
} from '@/lib/username-policy';
import {
  buildPsnProfileUrl,
  psnHandleProblem,
  PSN_PROVIDERS,
  type PsnProvider,
} from '@/lib/psn';
import { usernameProblem } from '@/lib/usernames';
import { cn } from '@/lib/utils';


export interface SettingsUser {
  username: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  bio: string | null;
  initialLinks: { provider: PsnProvider; handle: string }[];
  plan: string;
  usernameChangedAt: string | null;
  notifyFollowedUploads: boolean;
  uploadsUsed: number;
  twoFactorEnabled: boolean;
  recoveryCodesRemaining: number;
  isPrivileged: boolean;
  hasPassword: boolean;
}

type Availability =
  | 'same'
  | 'checking'
  | 'available'
  | 'taken'
  | 'reserved'
  | 'invalid'
  | 'rate-limited';

const SETTINGS_SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'account', label: 'Account' },
  { id: 'security', label: 'Security' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'app', label: 'App' },
  { id: 'plan', label: 'Plan' },
  { id: 'danger', label: 'Danger zone' },
] as const;

function HandleChip({ value }: { value: string }) {
  return (
    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.8125em] text-foreground">
      /u/{value}
    </code>
  );
}

function TwoFactorStepUpField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Authentication code</Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputMode="text"
        autoComplete="one-time-code"
        placeholder="123456 or recovery code"
      />
      <p className="text-xs text-muted-foreground">
        Required because two-factor authentication is on. Recovery codes work
        too.
      </p>
    </div>
  );
}

function Section({
  id,
  title,
  description,
  tone = 'default',
  children,
}: {
  id: string;
  title: string;
  description?: string;
  tone?: 'default' | 'danger';
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn(
        'panel-solid scroll-mt-28 rounded-2xl p-6 md:p-8',
        tone === 'danger' && 'border-destructive/40',
      )}
    >
      <h2
        className={cn(
          'font-headline text-xl font-bold tracking-tight',
          tone === 'danger' && 'text-destructive',
        )}
      >
        {title}
      </h2>
      {description && (
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      )}
      <div className="mt-6 space-y-6">{children}</div>
    </section>
  );
}

export function SettingsClient({ user }: { user: SettingsUser }) {
  const router = useRouter();
  const { user: sessionUser, refresh } = useAuth();
  const { toast } = useToast();

  const [activeSection, setActiveSection] = useState<string>(
    SETTINGS_SECTIONS[0].id,
  );
  const [savedUsername, setSavedUsername] = useState(user.username);
  const [username, setUsername] = useState(user.username);
  const [changedAt, setChangedAt] = useState(user.usernameChangedAt);
  const cooldown = usernameCooldownStatus(changedAt);
  const usernameLocked = cooldown.locked;
  const [probe, setProbe] = useState<{ value: string; state: Availability } | null>(
    null,
  );
  const [isSavingUsername, startSavingUsername] = useTransition();
  const [usernameDialogOpen, setUsernameDialogOpen] = useState(false);

  const [bio, setBio] = useState(user.bio ?? '');
  const [links, setLinks] = useState(user.initialLinks);
  const [savedBio, setSavedBio] = useState(user.bio ?? '');
  const [savedLinks, setSavedLinks] = useState(user.initialLinks);
  const [pendingNav, setPendingNav] = useState<string | null>(null);
  const [isSavingProfile, startSavingProfile] = useTransition();

  const [notifyFollowedUploads, setNotifyFollowedUploads] = useState(
    user.notifyFollowedUploads,
  );
  const [isSavingNotifications, startSavingNotifications] = useTransition();

  function handleNotifyToggle(next: boolean) {
    const previous = notifyFollowedUploads;
    setNotifyFollowedUploads(next);
    startSavingNotifications(async () => {
      const result = await updateNotificationPreferences(next);
      if (!result.success) {
        setNotifyFollowedUploads(previous);
        toast({
          title: 'Preference not saved',
          description: result.error,
          variant: 'danger',
        });
        return;
      }
      toast({
        title: 'Notifications updated',
        description: next
          ? 'You will hear about new platinums from hunters you follow.'
          : 'New platinum alerts from hunters you follow are off.',
        variant: 'success',
      });
    });
  }

  const linksKey = (value: { provider: PsnProvider; handle: string }[]) =>
    value
      .map((link) => `${link.provider}:${link.handle.trim().toLowerCase()}`)
      .sort()
      .join('|');

  const bioIssue = bioProblem(bio);
  const linkProblem = links.some(
    (link) =>
      !link.handle.trim() || psnHandleProblem(link.handle) === 'invalid',
  );
  const isProfileDirty =
    bio !== savedBio || linksKey(links) !== linksKey(savedLinks);
  const canSaveProfile = !bioIssue && !linkProblem;

  const usedProviders = new Set(links.map((link) => link.provider));
  const availableProviders = PSN_PROVIDERS.filter(
    (provider) => !usedProviders.has(provider.value),
  );

  function addLink() {
    const next = availableProviders[0];
    if (!next) return;
    setLinks((current) => [...current, { provider: next.value, handle: '' }]);
  }

  function removeLink(index: number) {
    setLinks((current) => current.filter((_, i) => i !== index));
  }

  function updateLink(
    index: number,
    patch: Partial<{ provider: PsnProvider; handle: string }>,
  ) {
    setLinks((current) =>
      current.map((link, i) => (i === index ? { ...link, ...patch } : link)),
    );
  }

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordOtp, setPasswordOtp] = useState('');
  const [isSavingPassword, startSavingPassword] = useTransition();

  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [emailPending, setEmailPending] = useState<string | null>(null);
  const [isSavingEmail, startSavingEmail] = useTransition();
  const canChangeEmail =
    newEmail.trim().length > 0 &&
    emailPassword.length > 0 &&
    (!user.twoFactorEnabled || emailOtp.trim().length > 0);

  const newPasswordIssue = newPassword ? passwordPolicyError(newPassword) : null;
  const passwordsMatch = Boolean(
    newPassword && confirmPassword && newPassword === confirmPassword,
  );
  const passwordDiffers = Boolean(
    newPassword && currentPassword && newPassword !== currentPassword,
  );
  const canChangePassword =
    Boolean(currentPassword) &&
    !newPasswordIssue &&
    passwordsMatch &&
    passwordDiffers &&
    (!user.twoFactorEnabled || passwordOtp.trim().length > 0);

  // Shape and "unchanged" are derived during render; only the network probe
  // needs an effect, so no setState runs synchronously in an effect body.
  const trimmedUsername = username.trim();
  const sameUsername = trimmedUsername === savedUsername;
  const isCaseOnlyChange =
    trimmedUsername.toLowerCase() === savedUsername.toLowerCase();
  const usernameIssue = sameUsername ? null : usernameProblem(trimmedUsername);
  const derivedAvailability: Availability | null = sameUsername
    ? 'same'
    : usernameIssue
      ? usernameIssue === 'reserved'
        ? 'reserved'
        : 'invalid'
      : null;

  useEffect(() => {
    if (usernameLocked) return;
    if (derivedAvailability !== null) return;

    let alive = true;
    const handle = setTimeout(async () => {
      try {
        const result = await checkUsernameAvailability(trimmedUsername);
        if (!alive) return;
        setProbe({
          value: trimmedUsername,
          state: result.available ? 'available' : (result.reason ?? 'invalid'),
        });
      } catch {
        if (alive) setProbe({ value: trimmedUsername, state: 'invalid' });
      }
    }, 500);

    return () => {
      alive = false;
      clearTimeout(handle);
    };
  }, [trimmedUsername, derivedAvailability, usernameLocked]);

  const availability: Availability =
    derivedAvailability ??
    (probe?.value === trimmedUsername ? probe.state : 'checking');

  useEffect(() => {
    if (!isProfileDirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isProfileDirty]);

  useEffect(() => {
    const ids = SETTINGS_SECTIONS.map((section) => section.id);
    let frame = 0;

    const updateActiveSection = () => {
      frame = 0;
      let next: (typeof SETTINGS_SECTIONS)[number]['id'] =
        SETTINGS_SECTIONS[0].id;
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2;

      if (atBottom) {
        const last = SETTINGS_SECTIONS.at(-1);
        if (last) next = last.id;
      } else {
        for (const id of ids) {
          const element = document.getElementById(id);
          if (element && element.getBoundingClientRect().top <= 140) {
            next = id;
          }
        }
      }

      setActiveSection((current) => (current === next ? current : next));
    };

    const handleScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(updateActiveSection);
    };

    updateActiveSection();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('hashchange', handleScroll);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('hashchange', handleScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  function handleNavigate(href: string) {
    if (isProfileDirty) {
      setPendingNav(href);
      return;
    }
    router.push(href);
  }

  function discardAndLeave() {
    setBio(savedBio);
    setLinks(savedLinks);
    const href = pendingNav;
    setPendingNav(null);
    if (href) router.push(href);
  }

  function handleSaveUsername() {
    startSavingUsername(async () => {
      const result = await updateUsername(username.trim());
      if (!result.success) {
        toast({
          title: 'Username not changed',
          description: result.error,
          variant: 'danger',
        });
        return;
      }
      setSavedUsername(result.username);
      setUsername(result.username);
      setChangedAt(result.changedAt);
      setUsernameDialogOpen(false);
      try {
        await refresh();
      } catch (error) {
        console.warn('[settings] could not refresh the session', error);
      }
      announceSessionRefresh();
      router.refresh();
      toast({
        title: 'Username updated',
        description: `Your profile now lives at /u/${result.username}.`,
        variant: 'success',
      });
    });
  }

  function handleSaveProfile() {
    const formData = new FormData();
    formData.set('bio', bio);
    formData.set(
      'links',
      JSON.stringify(
        links.map((link) => ({
          provider: link.provider,
          handle: link.handle.trim(),
        })),
      ),
    );

    startSavingProfile(async () => {
      const result = await updateProfile(formData);
      if (!result.success) {
        toast({
          title: 'Profile not saved',
          description: result.error,
          variant: 'danger',
        });
        return;
      }

      const nextLinks = result.links.map(({ provider, handle }) => ({
        provider,
        handle,
      }));
      const nextBio = result.bio ?? '';
      const hasAvatar = Boolean(sessionUser?.image ?? user.image);
      const wasComplete =
        hasAvatar &&
        Boolean(savedBio.trim()) &&
        savedLinks.length > 0;
      const isNowComplete =
        hasAvatar &&
        Boolean(nextBio.trim()) &&
        nextLinks.length > 0;

      setBio(nextBio);
      setSavedBio(nextBio);
      setLinks(nextLinks);
      setSavedLinks(nextLinks);

      router.refresh();
      if (!wasComplete && isNowComplete) {
        void fireProfileCompleteConfetti();
      }
      toast({
        title: 'Profile saved',
        description: 'Your bio and profile links are up to date.',
        variant: 'success',
      });
    });
  }

  function handleChangePassword() {
    const formData = new FormData();
    formData.set('currentPassword', currentPassword);
    formData.set('newPassword', newPassword);
    formData.set('confirmPassword', confirmPassword);
    if (user.twoFactorEnabled) formData.set('otp', passwordOtp.trim());

    startSavingPassword(async () => {
      const result = await changePassword(formData);
      if (!result.success) {
        toast({
          title: 'Password not changed',
          description: result.error,
          variant: 'danger',
        });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordOtp('');
      // The change bumped User.sessionVersion, so this tab's JWT is already
      // invalid. Clear the cookie and ask for a fresh sign-in with the new
      // password; other devices are signed out on their next request.
      await signOut({ callbackUrl: '/login?password=changed' });
    });
  }

  function handleChangeEmail() {
    const formData = new FormData();
    formData.set('email', newEmail.trim());
    formData.set('currentPassword', emailPassword);
    if (user.twoFactorEnabled) formData.set('otp', emailOtp.trim());

    startSavingEmail(async () => {
      const result = await requestEmailChange(formData);
      if (!result.success) {
        toast({
          title: 'Email not changed',
          description: result.error,
          variant: 'danger',
        });
        return;
      }
      setNewEmail('');
      setEmailPassword('');
      setEmailOtp('');
      setEmailPending(result.email);
      toast({
        title: 'Confirmation sent',
        description: `Open the link we sent to ${result.email}. Your current address still works until you confirm.`,
        variant: 'success',
      });
    });
  }

  const plan = planConfig(user.plan);
  const upgrade = nextPlan(user.plan);
  const remaining = uploadsRemaining(user.uploadsUsed, user.plan);

  const availabilityCopy: Record<Availability, string | null> = {
    same: null,
    checking: 'Checking availability…',
    available: 'Available',
    taken: 'That username is already taken.',
    reserved: 'That username is reserved.',
    invalid: '3–20 characters: letters, numbers, dashes and underscores.',
    'rate-limited': 'Too many checks. Wait a moment and try again.',
  };

  return (
    <div className="container max-w-3xl py-8 md:py-12">
      <header className="mb-8">
        <p className="field-mark">Account</p>
        <h1 className="mt-2 font-headline text-3xl font-bold tracking-tight md:text-4xl">
          Settings
        </h1>
        <p className="mt-2 text-muted-foreground">
          Manage your identity, security and plan.
        </p>
        <div className="mt-3 text-sm">
          <button
            type="button"
            onClick={() => handleNavigate(`/u/${savedUsername}`)}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            ← Back to your profile
          </button>
        </div>
      </header>

      <nav
        aria-label="Settings sections"
        className="mb-6 flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-full border border-border/70 bg-background/40 p-0.5 text-xs"
      >
        {SETTINGS_SECTIONS.map((section) => {
          const active = activeSection === section.id;
          return (
            <a
              key={section.id}
              href={`#${section.id}`}
              aria-current={active ? 'location' : undefined}
              onClick={() => setActiveSection(section.id)}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-1.5 font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {section.label}
            </a>
          );
        })}
      </nav>

      <div className="space-y-6">
        <Section
          id="profile"
          title="Profile"
          description="How trophy hunters see you on the board."
        >
          <ProfileCompletion
            hasAvatar={Boolean(sessionUser?.image ?? user.image)}
            hasBio={Boolean(savedBio.trim())}
            hasLinks={savedLinks.length > 0}
          />

          <AvatarField username={savedUsername} initialImage={user.image} />

          <div className="h-px bg-border" />

          <div className="space-y-2">
            <Label htmlFor="settings-username">Username</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative w-full sm:flex-1">
                <Input
                  id="settings-username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  maxLength={20}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="settings-username-hint"
                  disabled={usernameLocked}
                  className="pr-20"
                />
                {!usernameLocked &&
                  (username !== savedUsername || username.length > 0) && (
                    <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
                      {username !== savedUsername && (
                        <button
                          type="button"
                          onClick={() => setUsername(savedUsername)}
                          aria-label="Reset username"
                          title="Reset to your saved username"
                          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      )}
                      {username.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setUsername('')}
                          aria-label="Clear username"
                          title="Clear username"
                          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  )}
              </div>
              {!usernameLocked && (
                <Button
                  type="button"
                  onClick={() => setUsernameDialogOpen(true)}
                  disabled={
                    availability !== 'available' || isSavingUsername
                  }
                  className="shrink-0"
                >
                  {isSavingUsername && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Save username
                </Button>
              )}
            </div>
            <p
              id="settings-username-hint"
              className={cn(
                'text-xs',
                availability === 'available'
                  ? 'text-emerald-600'
                  : availability === 'same' || availability === 'checking'
                    ? 'text-muted-foreground'
                    : 'text-destructive',
              )}
              aria-live="polite"
            >
              {usernameLocked && cooldown.nextAt
                ? `You can change it again on ${formatUsernameChangeDate(cooldown.nextAt)} (once every 12 months).`
                : (availabilityCopy[availability] ??
                  'This is also your public profile URL.')}
            </p>
          </div>

          <div className="h-px bg-border" />

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="settings-bio">Bio</Label>
              <Textarea
                id="settings-bio"
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                maxLength={BIO_MAX_LENGTH}
                rows={3}
                placeholder="Short line about your trophy hunting."
              />
              <p className="text-xs text-muted-foreground">
                {bio.length}/{BIO_MAX_LENGTH} · shown in your About tab. Plain
                text only — HTML, &lt; &gt; and javascript: are not allowed.
              </p>
              {bioIssue && (
                <p className="text-xs text-destructive" role="alert">
                  {BIO_PROBLEM_MESSAGE[bioIssue]}
                </p>
              )}
            </div>

            <div className="space-y-3">
              <Label>PlayStation profiles</Label>

              {links.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No profile links yet. Add one or more sites where your PSN
                  profile lives.
                </p>
              )}

              {links.length > 0 && (
                <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 bg-background/40">
                  {links.map((link, index) => {
                    const preview =
                      link.handle.trim() &&
                      psnHandleProblem(link.handle) !== 'invalid'
                        ? buildPsnProfileUrl(
                            link.provider,
                            link.handle.trim(),
                          )
                        : null;
                    const invalid =
                      psnHandleProblem(link.handle) === 'invalid';
                    const providerOptions = PSN_PROVIDERS.filter(
                      (provider) =>
                        provider.value === link.provider ||
                        !usedProviders.has(provider.value),
                    );
                    const icon =
                      PSN_PROVIDERS.find(
                        (provider) => provider.value === link.provider,
                      )?.icon ?? '/psn-icons/psnprofiles.png';

                    return (
                      <li
                        key={`${link.provider}-${index}`}
                        className="p-3"
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <div className="flex min-w-0 items-center gap-2 sm:flex-none">
                            <Image
                              src={icon}
                              alt=""
                              width={18}
                              height={18}
                              className="h-[18px] w-[18px] shrink-0 rounded-[3px]"
                            />
                            <Select
                              value={link.provider}
                              onValueChange={(value) =>
                                updateLink(index, {
                                  provider: value as PsnProvider,
                                })
                              }
                            >
                              <SelectTrigger
                                className="h-9 w-full min-w-0 sm:w-[12.5rem]"
                                aria-label={`Profile provider ${index + 1}`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {providerOptions.map((provider) => (
                                  <SelectItem
                                    key={provider.value}
                                    value={provider.value}
                                  >
                                    {provider.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex min-w-0 items-center gap-1.5 sm:flex-1">
                            <Input
                              value={link.handle}
                              onChange={(event) =>
                                updateLink(index, {
                                  handle: event.target.value,
                                })
                              }
                              placeholder="Your PSN nickname"
                              maxLength={16}
                              autoComplete="off"
                              spellCheck={false}
                              aria-label={`PSN nickname ${index + 1}`}
                              className="h-9 w-full min-w-0"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => removeLink(index)}
                              aria-label={`Remove profile link ${index + 1}`}
                              className="h-9 w-9 shrink-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                        {preview ? (
                          <p className="mt-1.5 truncate text-xs text-muted-foreground sm:pl-6">
                            →{' '}
                            <span className="font-medium text-foreground">
                              {preview}
                            </span>
                          </p>
                        ) : invalid ? (
                          <p
                            className="mt-1.5 text-xs text-destructive sm:pl-6"
                            role="alert"
                          >
                            3–16 characters: letters, numbers, dashes or
                            underscores.
                          </p>
                        ) : (
                          <p className="mt-1.5 truncate text-xs text-muted-foreground sm:pl-6">
                            Type the nickname; we build the link.
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addLink}
                disabled={availableProviders.length === 0}
                className="w-full sm:w-auto"
              >
                <Plus className="h-4 w-4" />
                Add profile
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={handleSaveProfile}
                disabled={isSavingProfile || !canSaveProfile || !isProfileDirty}
              >
                {isSavingProfile ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save profile
              </Button>
              {isProfileDirty && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setBio(savedBio);
                    setLinks(savedLinks);
                  }}
                  disabled={isSavingProfile}
                >
                  <Undo2 className="h-4 w-4" />
                  Discard changes
                </Button>
              )}
              {isProfileDirty && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/10 px-2.5 py-1 text-xs font-semibold text-warning-foreground">
                  <CircleAlert className="h-3.5 w-3.5" aria-hidden />
                  Unsaved changes
                </span>
              )}
            </div>
          </div>

          {!usernameLocked && (
          <AlertDialog
            open={usernameDialogOpen}
            onOpenChange={(open) => !isSavingUsername && setUsernameDialogOpen(open)}
          >
            <AlertDialogContent className="max-h-[85vh] w-[calc(100%-2rem)] max-w-[28rem] overflow-y-auto">
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2">
                  <CircleAlert
                    className="h-5 w-5 text-destructive"
                    aria-hidden
                  />
                  Change your username?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Your profile moves from <HandleChip value={savedUsername} /> to{' '}
                  <HandleChip value={trimmedUsername} /> immediately.
                </AlertDialogDescription>
              </AlertDialogHeader>

              <ul className="space-y-3 text-sm">
                <li className="flex gap-2">
                  <Link2
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span>
                    <strong className="font-semibold text-foreground">
                      Old links stop working.
                    </strong>{' '}
                    Links people saved to <HandleChip value={savedUsername} />{' '}
                    will show that the profile moved. In-app notifications are
                    updated automatically.
                  </span>
                </li>
                {!isCaseOnlyChange && (
                  <li className="flex gap-2">
                    <Lock
                      className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span>
                      <strong className="font-semibold text-foreground">
                        Your old handle stays reserved.
                      </strong>{' '}
                      Nobody can claim <HandleChip value={savedUsername} />{' '}
                      again, including you.
                    </span>
                  </li>
                )}
                <li className="flex gap-2">
                  <CalendarClock
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span>
                    <strong className="font-semibold text-foreground">
                      One change every 12 months.
                    </strong>{' '}
                    You can change it again on{' '}
                    <span className="font-semibold text-foreground">
                      {formatUsernameChangeDate(nextUsernameChangeAt(new Date()))}
                    </span>
                    .
                  </span>
                </li>
              </ul>

              <AlertDialogFooter>
                <AlertDialogCancel disabled={isSavingUsername}>
                  Cancel
                </AlertDialogCancel>
                <Button
                  type="button"
                  onClick={handleSaveUsername}
                  disabled={isSavingUsername}
                >
                  {isSavingUsername && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Change username
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          )}
        </Section>

        <Section
          id="account"
          title="Account"
          description="Your sign-in details and password."
        >
          <div className="space-y-2">
            <Label htmlFor="settings-email">Email</Label>
            <Input id="settings-email" value={user.email} readOnly disabled />
            <div className="flex flex-wrap items-center gap-3">
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                  Verified
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning-foreground">
                    <CircleAlert className="h-3.5 w-3.5" aria-hidden />
                    Not verified
                  </span>
                  <ResendVerificationButton />
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {user.emailVerified
                ? 'Use the form below to move your account to a different address.'
                : 'Verify your email to unlock uploading, voting and following.'}
            </p>
          </div>

          <div className="h-px bg-border" />

          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Mail className="h-4 w-4 text-muted-foreground" aria-hidden />
              Change email
            </p>
            <div className="grid max-w-md gap-4">
              <div className="space-y-2">
                <Label htmlFor="new-email">New email</Label>
                <Input
                  id="new-email"
                  type="email"
                  value={newEmail}
                  onChange={(event) => setNewEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email-current-password">Current password</Label>
                <PasswordInput
                  id="email-current-password"
                  value={emailPassword}
                  onChange={(event) => setEmailPassword(event.target.value)}
                  autoComplete="current-password"
                />
              </div>
              {user.twoFactorEnabled && (
                <TwoFactorStepUpField
                  id="email-otp"
                  value={emailOtp}
                  onChange={setEmailOtp}
                />
              )}
            </div>
            {emailPending && (
              <p
                role="status"
                aria-live="polite"
                className="max-w-md rounded-lg border border-emerald-600/30 bg-emerald-600/10 px-4 py-3 text-sm text-emerald-700"
              >
                Confirmation sent to <strong>{emailPending}</strong>. Open the
                link to finish. Your current address still works until then.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              We will email a 30-minute link to the new address and warn your
              current one. Confirming it closes every session.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={handleChangeEmail}
              disabled={isSavingEmail || !canChangeEmail}
            >
              {isSavingEmail ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mail className="h-4 w-4" />
              )}
              Send confirmation
            </Button>
          </div>

          <div className="h-px bg-border" />

          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden />
              Change password
            </p>
            <div className="grid max-w-md gap-4">
              <div className="space-y-2">
                <Label htmlFor="current-password">Current</Label>
                <PasswordInput
                  id="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-password">New</Label>
                <PasswordInput
                  id="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  aria-describedby="password-rules"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirm</Label>
                <PasswordInput
                  id="confirm-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                />
              </div>
              {user.twoFactorEnabled && (
                <TwoFactorStepUpField
                  id="password-otp"
                  value={passwordOtp}
                  onChange={setPasswordOtp}
                />
              )}
            </div>

            <PasswordRules
              id="password-rules"
              value={newPassword}
              confirm={confirmPassword}
              current={currentPassword}
            />

            <Button
              type="button"
              variant="outline"
              onClick={handleChangePassword}
              disabled={isSavingPassword || !canChangePassword}
            >
              {isSavingPassword ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              Update password
            </Button>
          </div>
        </Section>

        <Section
          id="security"
          title="Security"
          description="Two-factor authentication and account protection."
        >
          <TwoFactorSettings
            enabled={user.twoFactorEnabled}
            required={user.isPrivileged}
            username={savedUsername}
            recoveryCodesRemaining={user.recoveryCodesRemaining}
            hasPassword={user.hasPassword}
          />
        </Section>

        <Section
          id="notifications"
          title="Notifications"
          description="What lands in your bell."
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <Label
                htmlFor="notify-followed-uploads"
                className="flex items-center gap-2 text-sm font-semibold"
              >
                <Bell className="h-4 w-4 text-muted-foreground" aria-hidden />
                New platinums from hunters you follow
              </Label>
              <p className="text-sm text-muted-foreground">
                Get an in-app notice when someone you follow publishes a
                platinum. Several uploads in a day arrive as one notice.
              </p>
            </div>
            <Switch
              id="notify-followed-uploads"
              checked={notifyFollowedUploads}
              onCheckedChange={handleNotifyToggle}
              disabled={isSavingNotifications}
              aria-label="Notify me about new platinums from hunters I follow"
            />
          </div>

          <div className="h-px bg-border" />

          <PushSettings />
        </Section>

        <Section
          id="app"
          title="App"
          description="Install Platinum Showcase on your device."
        >
          <InstallAppRow />
        </Section>

        <Section
          id="plan"
          title="Plan & billing"
          description="What your account can do today."
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs font-semibold">
              <Crown className="h-3.5 w-3.5" aria-hidden />
              {user.plan}
            </span>
            <span className="text-sm text-muted-foreground">
              {plan.monthlyUploadLimit === Infinity
                ? 'Unlimited uploads (fair use)'
                : `${plan.monthlyUploadLimit} uploads per month`}
            </span>
          </div>

          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border/70 p-4">
              <dt className="field-mark">Uploads</dt>
              <dd className="mt-1 text-sm">
                {plan.monthlyUploadLimit === Infinity ? (
                  <>Unlimited uploads this month</>
                ) : (
                  <>
                    <span className="tabular">{user.uploadsUsed}</span> of{' '}
                    <span className="tabular">{plan.monthlyUploadLimit}</span>{' '}
                    used{' '}
                    <span className="text-muted-foreground/60" aria-hidden>
                      ·
                    </span>{' '}
                    <span className="tabular font-semibold text-live">
                      {remaining}
                    </span>{' '}
                    {remaining === 1 ? 'upload' : 'uploads'} left this month
                  </>
                )}
              </dd>
            </div>
            <div className="rounded-xl border border-border/70 p-4">
              <dt className="field-mark">Watermark</dt>
              <dd className="mt-1 text-sm">
                {plan.watermark ? 'On your uploads' : 'Removed'}
              </dd>
            </div>
          </dl>

          <p className="text-sm text-muted-foreground">
            Billing is not live yet — nothing is charged. Managing or cancelling
            a subscription will arrive with Stripe.
          </p>

          {upgrade && (
            <Button asChild variant="outline" className="w-fit">
              <Link
                href="/pricing"
                onClick={(event) => {
                  if (!isProfileDirty) return;
                  event.preventDefault();
                  setPendingNav('/pricing');
                }}
              >
                See {upgrade} plans
                <ExternalLink className="h-4 w-4" />
              </Link>
            </Button>
          )}
        </Section>

        <Section
          id="danger"
          title="Danger zone"
          description="This action is permanent."
          tone="danger"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Deleting your account removes your profile, platinums and uploaded
              images.
            </p>
            <DeleteAccount
              username={savedUsername}
              email={user.email}
              hasPassword={user.hasPassword}
              twoFactorEnabled={user.twoFactorEnabled}
            />
          </div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Check className="h-3.5 w-3.5" aria-hidden />
            {user.hasPassword
              ? user.twoFactorEnabled
                ? 'You will be asked for your username, password and authentication code.'
                : 'You will be asked for your username and password.'
              : 'You will be asked for your username, then we email you a confirmation link.'}
          </p>
        </Section>
      </div>

      <AlertDialog
        open={pendingNav !== null}
        onOpenChange={(open) => !open && setPendingNav(null)}
      >
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-[28rem]">
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Your bio and PlayStation link changes will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={discardAndLeave}>
              Discard and leave
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
