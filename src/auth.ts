import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import type { Provider } from "next-auth/providers";
import type { Adapter } from "next-auth/adapters";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/generated/prisma/enums";
import { generatedAvatarUrl } from "@/lib/generated-avatar";
import { resolvePinnedAuthBaseUrl } from "@/lib/auth-base-url";
import { consumeLoginAttempt } from "@/lib/login-rate-limit";
import {
  clearFailedPasswordAttempts,
  isAccountLocked,
  registerFailedPasswordAttempt,
} from "@/lib/account-lockout";
import { isSessionVersionStale } from "@/lib/session-revocation";
import { queueAccountLockedNotice } from "@/lib/email/account-locked";
import { verifyTwoFactorLogin } from "@/lib/two-factor";
import {
  consumeOAuthTwoFactorChallenge,
  findPendingOAuthTwoFactorChallenge,
  issueOAuthTwoFactorChallenge,
} from "@/lib/two-factor-challenge";
import bcrypt from "bcrypt";

const googleOAuthConfigured = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
);

class TwoFactorRequiredError extends CredentialsSignin {
  code = "2fa_required";
}

class TwoFactorRateLimitedError extends CredentialsSignin {
  code = "2fa_rate_limited";
}

class OAuthChallengeExpiredError extends CredentialsSignin {
  code = "oauth_challenge_expired";
}

// Valid bcrypt hash (cost 12) of a throwaway string. Compared against when
// the account does not exist so the "no such user" and "wrong password"
// branches take the same time and cannot be told apart by response latency.
const DUMMY_PASSWORD_HASH =
  "$2b$12$3qJxXPrwQTdQh7p0pGuepeFo6di5kEMD77.iumqazC/E65FwtbDXC";

const credentialsProvider = Credentials({
  name: "credentials",
  credentials: {
    email: { label: "Email", type: "email" },
    password: { label: "Password", type: "password" },
    otp: { label: "Authentication code", type: "text" },
  },
  async authorize(credentials) {
    // Credentials sign-up stores emails lower-cased, so normalize here too
    // (otherwise "Pepe@Mail.com " would never match an existing account).
    const email = (credentials?.email as string | undefined)?.trim().toLowerCase();
    const password = credentials?.password as string | undefined;

    if (!email || !password) return null;

    // Brute-force barrier lives here (not only in the login Server Action) so
    // direct calls to /api/auth/callback/credentials are also capped per
    // account and per client address. Checked before the DB lookup so
    // non-existent emails consume the budget too (no limit-based enumeration).
    const headerList = await headers();
    const ip =
      headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    await consumeLoginAttempt(email, ip);

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.passwordHash) {
      // Burn the same bcrypt work factor as a real compare (see the dummy
      // hash above): timing must not reveal whether the email exists.
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      return null;
    }

    // Persistent lockout (survives the 5-minute sliding windows): once the
    // threshold is crossed the account rejects even the correct password
    // until the progressive backoff expires or the password is reset.
    if (isAccountLocked(user.lockedUntil)) return null;

    const isValid = await bcrypt.compare(password, user.passwordHash);

    if (!isValid) {
      const failure = await registerFailedPasswordAttempt(
        user.id,
        user.failedLoginAttempts,
      );
      if (failure.lockedUntil) {
        await queueAccountLockedNotice({
          email: user.email,
          username: user.username,
          lockedUntil: failure.lockedUntil,
        });
      }
      return null;
    }

    // The password itself was the brute-force target, so a correct guess
    // clears the counters (the 2FA step keeps its own OTP budget).
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await clearFailedPasswordAttempts(user.id);
    }

    if (user.twoFactorEnabled) {
      const otp = (credentials?.otp as string | undefined)?.trim();
      if (!otp) throw new TwoFactorRequiredError();

      const result = await verifyTwoFactorLogin(
        user.id,
        user.twoFactorSecret,
        otp,
      );
      if (result === "rate-limited") throw new TwoFactorRateLimitedError();
      if (result !== "ok") throw new CredentialsSignin();
    }

    return {
      id: user.id,
      name: user.username,
      email: user.email,
      image: user.image ?? generatedAvatarUrl(user.username ?? user.email),
      role: user.role,
      emailConfirmed: Boolean(user.emailVerified),
      sessionVersion: user.sessionVersion,
    };
  },
});

// Exchanges the short-lived ticket issued by the Google callback for a
// session once the user proves possession of the second factor. The ticket is
// only created after Google verified the account, so it is proof of the first
// factor; TOTP enforcement (rate limits, one-shot codes and recovery codes)
// reuses the same helper as the password flow.
const oauthTwoFactorProvider = Credentials({
  id: "oauth-2fa",
  name: "oauth-2fa",
  credentials: {
    challenge: { label: "Challenge", type: "text" },
    otp: { label: "Authentication code", type: "text" },
  },
  async authorize(credentials) {
    const challengeToken = credentials?.challenge as string | undefined;
    const otp = (credentials?.otp as string | undefined)?.trim();
    if (!challengeToken || !otp) return null;

    const pending = await findPendingOAuthTwoFactorChallenge(challengeToken);
    if (!pending) throw new OAuthChallengeExpiredError();

    const user = await prisma.user.findUnique({
      where: { id: pending.userId },
    });
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      throw new OAuthChallengeExpiredError();
    }

    const result = await verifyTwoFactorLogin(
      user.id,
      user.twoFactorSecret,
      otp,
    );
    if (result === "rate-limited") throw new TwoFactorRateLimitedError();
    if (result !== "ok") throw new CredentialsSignin();

    // A code already verified cannot be reused to claim a second session.
    if (!(await consumeOAuthTwoFactorChallenge(pending.id))) {
      throw new OAuthChallengeExpiredError();
    }

    return {
      id: user.id,
      name: user.username,
      email: user.email,
      image: user.image ?? generatedAvatarUrl(user.username ?? user.email),
      role: user.role,
      emailConfirmed: Boolean(user.emailVerified),
      sessionVersion: user.sessionVersion,
    };
  },
});

const providers: Provider[] = [credentialsProvider, oauthTwoFactorProvider];

// The Google access/refresh/id tokens are dead weight: the session strategy is
// JWT and the app never calls Google APIs on the user's behalf. Persisting
// them anyway (the @auth/prisma-adapter default) only widens the blast radius
// of a database read compromise, so they are dropped before the Account row
// is created — omitting the fields leaves the nullable columns null.
const baseAdapter = PrismaAdapter(prisma);
const adapter: Adapter = {
  ...baseAdapter,
  async linkAccount(account) {
    // Destructure-drop the token fields: omitting them leaves the nullable
    // columns null instead of persisting credentials nobody consumes. The
    // return value is discarded by @auth/core, so void suffices here.
    const safeAccount = { ...account };
    delete safeAccount.access_token;
    delete safeAccount.refresh_token;
    delete safeAccount.id_token;
    delete safeAccount.expires_at;
    delete safeAccount.session_state;
    await baseAdapter.linkAccount?.(safeAccount);
  },
};

if (googleOAuthConfigured) {
  providers.push(
    Google({
      // Existing password accounts are not linked by email automatically: the
      // user has to sign in with the password first (then connect Google from
      // Settings if desired). Linking by email would bypass their 2FA.
      allowDangerousEmailAccountLinking: false,
      authorization: { params: { prompt: "select_account" } },
    }),
  );
}

// Pin the base URL before the Auth.js config is built: parseUrl() prefers the
// environment AUTH_URL over request Host headers, so in production a spoofed
// Host/x-forwarded-host can no longer drive OAuth callbacks, redirects or
// cookie attributes (in development the request host keeps being trusted).
// Always write the resolved value back — Vercel can expose AUTH_URL as an
// empty string, and empty is not nullish, which would defeat the precedence.
const pinnedAuthBaseUrl = resolvePinnedAuthBaseUrl();
if (pinnedAuthBaseUrl) process.env.AUTH_URL = pinnedAuthBaseUrl;

export const { handlers, signIn, signOut, auth } = NextAuth({
  adapter,
  session: { strategy: "jwt" },
  // Trust the request host (and x-forwarded-*) so the app works behind a
  // proxy/tunnel as well as on localhost and Vercel. Needed because an empty
  // AUTH_URL ("") is not nullish and would otherwise flip this to false.
  // Production host-header injection is neutralised by the pinned base URL
  // above, not by this flag (Auth.js rejects every request when it is false).
  trustHost: true,
  pages: {
    signIn: "/login",
    error: "/login",
    // OAuth users are created without a handle: send them to the onboarding
    // page before they can use the rest of the app.
    newUser: "/welcome",
  },
  providers,
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!account || account.provider !== "google") return true;

      const googleProfile = profile as
        | { email?: string | null; email_verified?: boolean }
        | undefined;

      // Google is authoritative for the address: never create a session for an
      // email it has not verified.
      if (googleProfile?.email_verified !== true) {
        return "/login?error=oauth_unverified";
      }

      const email = (googleProfile?.email ?? user?.email ?? "")
        .trim()
        .toLowerCase();

      // Look up both the already-linked account (user.id) and a password
      // account that shares the address. The latter is not linked
      // automatically; it is checked so 2FA cannot be bypassed through the
      // OAuth redirect.
      const or = [
        ...(user?.id ? [{ id: user.id }] : []),
        ...(email ? [{ email }] : []),
      ];
      if (or.length === 0) return true;

      const matches = await prisma.user.findMany({
        where: { OR: or },
        select: { id: true, email: true, twoFactorEnabled: true },
      });

      // Only a Google account that is actually linked to an app user (the
      // adapter resolved user.id for it) may start the TOTP challenge.
      const linked = matches.find((match) => match.id === user?.id);
      if (linked?.twoFactorEnabled) {
        const { token } = await issueOAuthTwoFactorChallenge(linked.id);
        return `/login?oauth2fa=${encodeURIComponent(token)}`;
      }

      // A password account sharing the address is not linked automatically;
      // it is checked so 2FA cannot be bypassed through the OAuth redirect.
      if (matches.some((match) => match.twoFactorEnabled)) {
        return "/login?error=oauth_2fa";
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.sessionVersion = user.sessionVersion ?? 0;
      }

      const userId = (token.id ?? token.sub) as string | undefined;
      if (!userId) return token;

      // One primary-key read per request. It covers both the identity refresh
      // that Settings triggers through useSession().update() and session
      // revocation: a password change/reset bumps User.sessionVersion, so any
      // JWT minted before it (stolen or from another device) is rejected and
      // Auth.js clears the cookie when this callback returns null.
      const fresh = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          username: true,
          email: true,
          image: true,
          role: true,
          emailVerified: true,
          sessionVersion: true,
        },
      });
      if (!fresh) return null;

      if (user) {
        // Sign-in through an adapter may not carry the custom field; adopt the
        // version currently in the database instead of trusting the default.
        token.sessionVersion = fresh.sessionVersion;
      } else if (
        isSessionVersionStale(
          token.sessionVersion as number | undefined,
          fresh.sessionVersion,
        )
      ) {
        return null;
      }

      // Always mirror the database identity. This is what makes the first
      // Google sign-in correct: the adapter creates the row with the Google
      // display name, and the handle only exists after /welcome. An incomplete
      // profile therefore has a null username (and a generated avatar) until
      // onboarding finishes.
      token.username = fresh.username;
      token.email = fresh.email;
      token.picture = fresh.username
        ? fresh.image ?? generatedAvatarUrl(fresh.username)
        : generatedAvatarUrl(userId);
      token.role = fresh.role;
      token.emailConfirmed = Boolean(fresh.emailVerified);

      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = (token.id ?? token.sub) as string;
        session.user.image = token.picture as string | undefined;
        // Keep this nullish on purpose: the header and the onboarding gate use
        // a missing handle to send OAuth users to /welcome.
        session.user.name = (token.username as string | null | undefined) ?? null;
        session.user.role = (token.role as Role | undefined) ?? "USER";
        session.user.emailConfirmed = Boolean(token.emailConfirmed);
      }
      return session;
    },
  },
});