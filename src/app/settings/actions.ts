"use server";

import { createHash } from "crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import bcrypt from "bcrypt";
import sharp from "sharp";
import { auth } from "@/auth";
import { getClientIp } from "@/lib/client-ip";
import { prisma } from "@/lib/prisma";
import { repointNotificationLinks } from "@/lib/notifications";
import { requestEmailVerification } from "@/lib/email/verification";
import { sendPasswordChangedNotice } from "@/lib/email/password-reset";
import {
  requestEmailChange as requestEmailChangeLink,
  type RequestEmailChangeResult,
} from "@/lib/email/change-email";
import {
  requestAccountDelete as requestAccountDeleteLink,
  sendAccountDeletedNotice,
  type RequestAccountDeleteResult,
} from "@/lib/email/account-delete";
import { deleteAccountData } from "@/lib/account-deletion";
import {
  DISPOSABLE_EMAIL_ERROR,
  EMAIL_IN_USE_ERROR,
} from "@/lib/email/address";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  isRecentPassword,
  rememberPassword,
  PASSWORD_REUSE_ERROR,
} from "@/lib/password-history";
import { detectImageType } from "@/lib/image-signature";
import {
  avatarImageKey,
  deleteImage,
  isStorageConfigured,
  putImage,
} from "@/lib/b2";
import { generatedAvatarUrl } from "@/lib/generated-avatar";
import { usernameIsTaken, reserveUsername } from "@/lib/username-registry";
import {
  formatUsernameChangeDate,
  usernameCooldownStatus,
} from "@/lib/username-policy";
import { triageImageHash } from "@/lib/ai-triage";
import {
  BIO_MAX_LENGTH,
  BIO_PROBLEM_MESSAGE,
  bioProblem,
  sanitizeBio,
} from "@/lib/bio";
import { BCRYPT_COST, passwordPolicyError } from "@/lib/password";
import {
  parseProfileLinks,
  type ProfileLinkInput,
} from "@/lib/profile-links";
import {
  USERNAME_PROBLEM_MESSAGE,
  usernameProblem,
} from "@/lib/usernames";
import {
  STEP_UP_USER_SELECT,
  verifyStepUp,
} from "@/lib/settings-step-up";

export type ProfileUpdateResult =
  | { success: true; bio: string | null; links: ProfileLinkInput[] }
  | { success: false; error: string };

export type UsernameUpdateResult =
  | { success: true; username: string; changedAt: string }
  | { success: false; error: string };

export type AvatarUpdateResult =
  | { success: true; image: string; warning?: string }
  | { success: false; error: string };

export type PasswordUpdateResult =
  | { success: true }
  | { success: false; error: string };

export type DeleteAccountResult =
  | { success: true; platinumCount: number; receiptSent: boolean }
  | { success: false; error: string };

export type AccountDeleteRequestResult =
  | { success: true; email: string }
  | { success: false; error: string };

export type EmailChangeRequestResult =
  | { success: true; email: string }
  | { success: false; error: string };

const EMAIL_CHANGE_ERROR: Record<
  Extract<RequestEmailChangeResult, { ok: false }>["reason"],
  string
> = {
  invalid: "Enter a valid email address.",
  disposable: DISPOSABLE_EMAIL_ERROR,
  same: "That is already your email address.",
  "in-use": EMAIL_IN_USE_ERROR,
  password: "Your current password is incorrect.",
  "no-password": "This account has no password to change.",
  "send-failed":
    "We could not send the confirmation email. Please try again in a few minutes.",
};

const MAX_AVATAR_BYTES = 4 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
const AVATAR_EDGE = 256;

const RATE_LIMITED =
  "Too many changes at once. Please wait a moment and try again.";

async function requireUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

function revalidateProfile(username: string | null | undefined): void {
  if (username) revalidatePath(`/u/${username}`);
}

/** Bio + the optional PlayStation profile link. */
export async function updateProfile(
  formData: FormData,
): Promise<ProfileUpdateResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  if (!(await checkRateLimit(`settings-profile:${userId}`, 20, 3_600_000)).ok) {
    return { success: false, error: RATE_LIMITED };
  }

  // Reject markup outright; sanitize as a second line of defence.
  const rawBio = String(formData.get("bio") ?? "");
  const bioIssue = bioProblem(rawBio);
  if (bioIssue) {
    return { success: false, error: BIO_PROBLEM_MESSAGE[bioIssue] };
  }
  const bio = sanitizeBio(rawBio);
  if (bio.length > BIO_MAX_LENGTH) {
    return {
      success: false,
      error: `Bio must be ${BIO_MAX_LENGTH} characters or fewer.`,
    };
  }

  const parsedLinks = parseProfileLinks(
    String(formData.get("links") ?? ""),
  );
  if (!parsedLinks.ok) {
    return { success: false, error: parsedLinks.error };
  }

  const user = await prisma.$transaction(async (tx) => {
    await tx.profileLink.deleteMany({ where: { userId } });
    if (parsedLinks.links.length > 0) {
      await tx.profileLink.createMany({
        data: parsedLinks.links.map((link) => ({
          userId,
          provider: link.provider,
          handle: link.handle,
          url: link.url,
        })),
      });
    }
    return tx.user.update({
      where: { id: userId },
      data: {
        bio: bio || null,
        // The normalized links are the source of truth now.
        psnProfileUrl: null,
      },
      select: { username: true },
    });
  });

  revalidateProfile(user.username);
  return {
    success: true,
    bio: bio || null,
    links: parsedLinks.links,
  };
}

export async function updateNotificationPreferences(
  notifyFollowedUploads: boolean,
): Promise<{ success: true } | { success: false; error: string }> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  if (typeof notifyFollowedUploads !== "boolean") {
    return { success: false, error: "That notification preference is not valid." };
  }

  if (
    !(await checkRateLimit(`settings-notifications:${userId}`, 20, 3_600_000))
      .ok
  ) {
    return { success: false, error: RATE_LIMITED };
  }

  await prisma.user.update({
    where: { id: userId },
    data: { notifyFollowedUploads },
  });
  revalidatePath("/settings");
  return { success: true };
}

export type ResendVerificationResult =
  | { success: true; alreadyVerified?: boolean }
  | { success: false; error: string };

export async function resendVerificationEmail(): Promise<ResendVerificationResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  const ip = getClientIp(await headers());
  const perUser = await checkRateLimit(
    `verify-resend:${userId}`,
    3,
    3_600_000,
  );
  const perIp = await checkRateLimit(
    `verify-resend-ip:${ip}`,
    10,
    3_600_000,
  );
  if (!perUser.ok || !perIp.ok) {
    return { success: false, error: RATE_LIMITED };
  }

  const result = await requestEmailVerification(userId);
  if (result.sent) return { success: true };
  if (result.reason === "verified") return { success: true, alreadyVerified: true };

  return {
    success: false,
    error: "We could not send the email right now. Try again in a few minutes.",
  };
}

/**
 * Sends a confirmation link to the new address. The account keeps its current
 * email until that link is consumed; the old address gets a security notice.
 */
export async function requestEmailChange(
  formData: FormData,
): Promise<EmailChangeRequestResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  const ip = getClientIp(await headers());
  const perUser = await checkRateLimit(
    `email-change:${userId}`,
    5,
    3_600_000,
  );
  const perIp = await checkRateLimit(
    `email-change-ip:${ip}`,
    10,
    3_600_000,
  );
  if (!perUser.ok || !perIp.ok) {
    return { success: false, error: RATE_LIMITED };
  }

  const newEmail = String(formData.get("email") ?? "").trim();
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const otp = String(formData.get("otp") ?? "");
  if (
    !newEmail ||
    newEmail.length > 254 ||
    currentPassword.length > 256 ||
    otp.length > 256
  ) {
    return { success: false, error: EMAIL_CHANGE_ERROR.invalid };
  }

  const account = await prisma.user.findUnique({
    where: { id: userId },
    select: STEP_UP_USER_SELECT,
  });
  if (!account) {
    return { success: false, error: "Your account could not be found." };
  }
  if (!account.passwordHash) {
    return { success: false, error: EMAIL_CHANGE_ERROR["no-password"] };
  }

  const stepUp = await verifyStepUp(
    { ...account, passwordHash: account.passwordHash },
    currentPassword,
    otp || undefined,
  );
  if (!stepUp.ok) {
    return { success: false, error: stepUp.error };
  }

  const result = await requestEmailChangeLink({
    userId,
    newEmail,
    currentPassword,
  });
  if (!result.ok) {
    return { success: false, error: EMAIL_CHANGE_ERROR[result.reason] };
  }

  return { success: true, email: result.newEmail };
}

/**
 * Handle changes are rare and touch the public URL, so they are throttled and
 * checked case-insensitively. The client refreshes the session afterwards.
 */
export async function updateUsername(
  input: string,
): Promise<UsernameUpdateResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  const username = (input ?? "").trim();
  const problem = usernameProblem(username);
  if (problem) {
    return { success: false, error: USERNAME_PROBLEM_MESSAGE[problem] };
  }

  if (!(await checkRateLimit(`settings-username:${userId}`, 5, 3_600_000)).ok) {
    return { success: false, error: RATE_LIMITED };
  }

  const current = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true, usernameChangedAt: true },
  });
  if (!current) {
    return { success: false, error: "Your account could not be found." };
  }

  const cooldown = usernameCooldownStatus(current.usernameChangedAt);
  if (cooldown.locked && cooldown.nextAt) {
    return {
      success: false,
      error: `You can change your username again on ${formatUsernameChangeDate(cooldown.nextAt)}.`,
    };
  }

  if (current.username === username) {
    return {
      success: true,
      username,
      changedAt: (current.usernameChangedAt ?? new Date()).toISOString(),
    };
  }

  if (await usernameIsTaken(username, userId)) {
    return { success: false, error: "That username is already taken." };
  }

  const changedAt = new Date();
  const sameLower =
    current.username?.toLowerCase() === username.toLowerCase();

  try {
    await prisma.$transaction(async (tx) => {
      // A case-only change does not free a different handle, so it is not
      // reserved (and would otherwise collide with the user's own history).
      if (current.username && !sameLower) {
        await reserveUsername(current.username, userId, tx);
      }
      if (current.username && current.username !== username) {
        await repointNotificationLinks(current.username, username, tx);
      }
      await tx.user.update({
        where: { id: userId },
        data: {
          username,
          name: username,
          usernameChangedAt: changedAt,
        },
      });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return { success: false, error: "That username is already taken." };
    }
    console.error("[settings] username update failed", error);
    return { success: false, error: "Could not change the username." };
  }

  revalidateProfile(current.username);
  revalidateProfile(username);
  return { success: true, username, changedAt: changedAt.toISOString() };
}

/**
 * Post-upload avatar screening. Runs in `after()` so a slow classifier never
 * blocks Settings. UNSAFE clears the avatar atomically (only if it is still the
 * one we just stored); REVIEW or an outage stays fail-open as before.
 */
async function screenAvatarAfterUpload(
  userId: string,
  image: string,
  processed: Buffer,
) {
  try {
    const hash = createHash("sha256").update(processed).digest("hex");
    const triage = await triageImageHash({
      hash: `avatar:${hash}`,
      data: processed,
      mimeType: "image/avif",
      kind: "avatar",
    });
    if (triage.verdict?.label !== "UNSAFE") return;

    const cleared = await prisma.user.updateMany({
      where: { id: userId, image },
      data: { image: null },
    });
    if (cleared.count === 0) return;

    revalidatePath("/", "layout");
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    revalidateProfile(user?.username ?? null);
  } catch (error) {
    console.warn("[settings] avatar screening failed", error);
  }
}

/** Square AVIF avatar, one stable key per account (overwrite replaces it). */
export async function updateAvatar(
  formData: FormData,
): Promise<AvatarUpdateResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  if (!isStorageConfigured()) {
    return { success: false, error: "Image storage is not configured yet." };
  }

  if (!(await checkRateLimit(`settings-avatar:${userId}`, 10, 3_600_000)).ok) {
    return { success: false, error: RATE_LIMITED };
  }

  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "Pick an image first." };
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return { success: false, error: "The image exceeds the 4 MB size limit." };
  }
  if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
    return { success: false, error: "Unsupported format. Use JPG, PNG or WEBP." };
  }

  const input = Buffer.from(await file.arrayBuffer());
  if (!detectImageType(input)) {
    return { success: false, error: "Unsupported format. Use JPG, PNG or WEBP." };
  }

  let processed: Buffer;
  try {
    processed = await sharp(input)
      .rotate()
      .resize({
        width: AVATAR_EDGE,
        height: AVATAR_EDGE,
        fit: "cover",
      })
      .avif({ quality: 80 })
      .toBuffer();
  } catch (error) {
    console.error("[settings] avatar processing failed", error);
    return { success: false, error: "The file is not a valid image." };
  }

  try {
    await putImage(avatarImageKey(userId), processed);
  } catch (error) {
    console.error("[settings] avatar storage put failed", error);
    return { success: false, error: "Could not upload the avatar. Try again." };
  }

  const image = `/api/avatars/${userId}?v=${Date.now()}`;
  const user = await prisma.user.update({
    where: { id: userId },
    data: { image },
    select: { username: true },
  });

  // Screen the stored bytes after responding; an UNSAFE verdict reverts it.
  after(() => screenAvatarAfterUpload(userId, image, processed));

  revalidateProfile(user.username);
  revalidatePath("/", "layout");
  return { success: true, image };
}

/** Removes the stored object and falls back to the generated avatar. */
export async function removeAvatar(): Promise<AvatarUpdateResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  if (!(await checkRateLimit(`settings-avatar:${userId}`, 10, 3_600_000)).ok) {
    return { success: false, error: RATE_LIMITED };
  }

  if (isStorageConfigured()) {
    try {
      await deleteImage(avatarImageKey(userId));
    } catch {
      // Best effort: clearing the DB reference is what the user sees.
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true },
  });
  const image = generatedAvatarUrl(user?.username ?? userId);

  // No stored image: the view/session layers resolve the generated art.
  await prisma.user.update({ where: { id: userId }, data: { image: null } });

  revalidateProfile(user?.username ?? null);
  revalidatePath("/", "layout");
  return { success: true, image };
}

export async function changePassword(
  formData: FormData,
): Promise<PasswordUpdateResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  if (!(await checkRateLimit(`settings-password:${userId}`, 10, 3_600_000)).ok) {
    return { success: false, error: RATE_LIMITED };
  }

  const current = String(formData.get("currentPassword") ?? "");
  const next = String(formData.get("newPassword") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");
  const otp = String(formData.get("otp") ?? "");
  if (otp.length > 256) {
    return { success: false, error: "That authentication code is not valid." };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: STEP_UP_USER_SELECT,
  });
  if (!user?.passwordHash) {
    return {
      success: false,
      error: "This account has no password to change.",
    };
  }

  const passwordIssue = passwordPolicyError(next);
  if (passwordIssue) {
    return { success: false, error: passwordIssue };
  }
  if (next !== confirm) {
    return { success: false, error: "The new passwords do not match." };
  }

  const stepUp = await verifyStepUp(
    { ...user, passwordHash: user.passwordHash },
    current,
    otp || undefined,
  );
  if (!stepUp.ok) {
    return { success: false, error: stepUp.error };
  }

  if (
    await isRecentPassword({
      db: prisma,
      userId,
      currentHash: user.passwordHash,
      password: next,
    })
  ) {
    return { success: false, error: PASSWORD_REUSE_ERROR };
  }

  const passwordHash = await bcrypt.hash(next, BCRYPT_COST);
  await prisma.$transaction(async (tx) => {
    await rememberPassword({
      db: tx,
      userId,
      passwordHash: user.passwordHash!,
    });
    await tx.user.update({
      where: { id: userId },
      // Invalidates every JWT issued before this change, including this tab.
      // The password is proven fresh, so any pending lockout is lifted too.
      data: {
        passwordHash,
        sessionVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
  });

  after(async () => {
    try {
      await sendPasswordChangedNotice({
        userId,
        email: user.email,
        username: user.username,
      });
    } catch (error) {
      console.error("[settings] could not send the security notice", error);
    }
  });

  return { success: true };
}

/**
 * Irreversible. Password accounts confirm with their password; accounts
 * without one (Google sign-ups) use the emailed confirmation link instead.
 * The client signs out on success.
 */
export async function deleteAccount(
  formData: FormData,
): Promise<DeleteAccountResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  if (!(await checkRateLimit(`settings-delete:${userId}`, 3, 3_600_000)).ok) {
    return { success: false, error: RATE_LIMITED };
  }

  const confirmUsername = String(formData.get("confirmUsername") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const otp = String(formData.get("otp") ?? "");
  if (otp.length > 256) {
    return { success: false, error: "That authentication code is not valid." };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...STEP_UP_USER_SELECT,
      platinums: { select: { id: true, imageUrl: true, hash: true } },
    },
  });
  if (!user) {
    return { success: false, error: "Your account could not be found." };
  }
  if (!user.passwordHash) {
    return {
      success: false,
      error:
        "This account signs in with Google and has no password. Confirm the deletion with the emailed link instead.",
    };
  }
  if (!user.username || confirmUsername !== user.username) {
    return {
      success: false,
      error: "Type your username exactly to confirm the deletion.",
    };
  }

  const stepUp = await verifyStepUp(
    { ...user, passwordHash: user.passwordHash },
    password,
    otp || undefined,
  );
  if (!stepUp.ok) {
    return { success: false, error: stepUp.error };
  }

  await deleteAccountData({
    id: userId,
    username: user.username,
    platinums: user.platinums,
  });

  const receiptSent = await sendAccountDeletedNotice({
    email: user.email,
    username: user.username,
  });

  return { success: true, platinumCount: user.platinums.length, receiptSent };
}

const ACCOUNT_DELETE_ERROR: Record<
  Extract<RequestAccountDeleteResult, { ok: false }>["reason"],
  string
> = {
  "not-found": "Your account could not be found.",
  "has-password":
    "This account has a password. Confirm the deletion with it in the same dialog.",
  unverified: "Verify your email before deleting the account.",
  "send-failed":
    "We could not send the confirmation email. Please try again in a few minutes.",
};

/**
 * Passwordless accounts cannot confirm with a password, so the dialog emails a
 * single-use link. The token is bound to the signed-in user and the deletion
 * itself happens on /confirm-account-delete.
 */
export async function requestAccountDelete(
  formData: FormData,
): Promise<AccountDeleteRequestResult> {
  const userId = await requireUserId();
  if (!userId) return { success: false, error: "You need to sign in first." };

  if (!(await checkRateLimit(`settings-delete:${userId}`, 3, 3_600_000)).ok) {
    return { success: false, error: RATE_LIMITED };
  }

  const confirmUsername = String(formData.get("confirmUsername") ?? "").trim();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true },
  });
  if (!user?.username || confirmUsername !== user.username) {
    return {
      success: false,
      error: "Type your username exactly to confirm the deletion.",
    };
  }

  const result = await requestAccountDeleteLink({ userId });
  if (!result.ok) {
    return { success: false, error: ACCOUNT_DELETE_ERROR[result.reason] };
  }

  return { success: true, email: result.email };
}

