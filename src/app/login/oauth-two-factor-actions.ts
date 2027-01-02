"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/auth";
import { safeRelativeCallback } from "@/lib/callback-url";

export interface OAuthTwoFactorLoginState {
  error?: string;
  /** Set on success; the page refreshes the client session and navigates. */
  redirectTo?: string;
  /** The pending Google challenge can no longer be redeemed. */
  challengeExpired?: boolean;
}

const CHALLENGE_EXPIRED =
  "Your Google sign-in expired. Sign in with Google again.";

export async function oauthTwoFactorLoginAction(
  _state: OAuthTwoFactorLoginState,
  formData: FormData,
): Promise<OAuthTwoFactorLoginState> {
  const challenge = String(formData.get("challenge") ?? "");
  const otp = String(formData.get("otp") ?? "").trim();
  const callbackUrl = safeRelativeCallback(
    formData.get("callbackUrl") as string | undefined,
  );

  if (!challenge) return { error: CHALLENGE_EXPIRED, challengeExpired: true };
  if (!otp) return { error: "Enter the code from your authenticator app." };

  try {
    // `redirect: false` mirrors the password flow: the client refreshes the
    // session provider before navigating, so the header does not stay stale.
    await signIn("oauth-2fa", { challenge, otp, redirect: false });
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      if (error.code === "oauth_challenge_expired") {
        return { error: CHALLENGE_EXPIRED, challengeExpired: true };
      }
      if (error.code === "2fa_rate_limited") {
        return {
          error:
            "Too many authentication attempts. Please wait a few minutes and try again.",
        };
      }
      return { error: "That authentication code is not valid. Try again." };
    }
    if (error instanceof AuthError) {
      return { error: "Could not sign in." };
    }
    throw error;
  }

  return { redirectTo: callbackUrl };
}
