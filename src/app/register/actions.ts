"use server";

import { after } from "next/server";
import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { getClientIp } from "@/lib/client-ip";
import bcrypt from "bcrypt";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  USERNAME_PROBLEM_MESSAGE,
  usernameProblem,
} from "@/lib/usernames";
import { usernameIsTaken } from "@/lib/username-registry";
import { BCRYPT_COST, passwordPolicyError } from "@/lib/password";
import { registrationEmailProblem } from "@/lib/email/address";
import { requestEmailVerification } from "@/lib/email/verification";
import { notifyNewUser } from "@/lib/new-user-notice";
import { signIn } from "@/auth";

export interface RegisterState {
  error?: string;
  /** Set on success; the page refreshes the client session and navigates. */
  redirectTo?: string;
}

export type UsernameReason = "invalid" | "reserved" | "taken" | "rate-limited";

export interface UsernameAvailability {
  available: boolean;
  reason?: UsernameReason;
}

/**
 * Live availability probe for the register form. Validates shape, blocks
 * reserved handles and checks the table case-insensitively, throttled per IP
 * so it can't be used to bulk-enumerate accounts.
 */
export async function checkUsernameAvailability(
  rawUsername: string,
): Promise<UsernameAvailability> {
  const username = (rawUsername ?? "").trim();

  const problem = usernameProblem(username);
  if (problem) {
    return {
      available: false,
      reason: problem === "reserved" ? "reserved" : "invalid",
    };
  }

  const ip = getClientIp(await headers());
  if (!(await checkRateLimit(`username-check:${ip}`, 60, 60_000)).ok) {
    return { available: false, reason: "rate-limited" };
  }

  return (await usernameIsTaken(username))
    ? { available: false, reason: "taken" }
    : { available: true };
}

export async function registerAction(_state: RegisterState, formData: FormData): Promise<RegisterState> {
  const username = (formData.get("username") as string)?.trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = formData.get("password") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  const problem = usernameProblem(username ?? "");
  if (problem) {
    return { error: USERNAME_PROBLEM_MESSAGE[problem] };
  }

  const ip = getClientIp(await headers());
  if (!(await checkRateLimit(`register:${ip}`, 5, 3_600_000)).ok) {
    return { error: "Too many sign-up attempts. Please wait a bit and try again." };
  }

  const emailProblem = await registrationEmailProblem(email);
  if (emailProblem) {
    return { error: emailProblem };
  }

  const passwordIssue = passwordPolicyError(password ?? "");
  if (passwordIssue) {
    return { error: passwordIssue };
  }
  if (password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  try {
    const emailTaken = await prisma.user.findFirst({
      where: { email },
      select: { id: true },
    });
    if (emailTaken) {
      return { error: "An account with that email already exists." };
    }
    if (await usernameIsTaken(username)) {
      return { error: "That username is already taken." };
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    const created = await prisma.user.create({
      data: {
        username,
        name: username,
        email,
        passwordHash,
      },
      select: { id: true, createdAt: true },
    });

    // Keep sign-up fast: both messages are best-effort and the UI exposes a
    // resend path from Settings and /upload.
    after(async () => {
      try {
        await requestEmailVerification(created.id);
      } catch (error) {
        console.error("[register] verification email failed", error);
      }
      await notifyNewUser({
        username,
        provider: "credentials",
        createdAt: created.createdAt,
      });
    });

    // `redirect: false` keeps navigation on the client so the page can refresh
    // the session provider first; a server-side redirect would leave the cached
    // header session stale until a hard reload.
    await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    return { redirectTo: "/" };
  } catch (error) {
    // Two sign-ups racing on the same handle/email slip past the pre-check;
    // the unique index catches them, so translate the violation for the user.
    if ((error as { code?: string }).code === "P2002") {
      const target = (error as { meta?: { target?: string[] | string } }).meta?.target;
      const fields = Array.isArray(target) ? target.join(",") : String(target ?? "");
      return {
        error: fields.includes("username")
          ? "That username is already taken."
          : "An account with that email already exists.",
      };
    }
    if (error instanceof AuthError) {
      return { error: "Account created, but sign-in failed. Try signing in manually." };
    }
    throw error;
  }
}
