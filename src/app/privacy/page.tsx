import { type Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy | Platinum Showcase',
  alternates: { canonical: '/privacy' },
};

const CONTACT_EMAIL = 'myplatinumshowcase@gmail.com';

export default function PrivacyPage() {
  return (
    <div className="container max-w-3xl py-8 md:py-12">
      <div className="mx-auto">
        <h1 className="text-4xl font-bold font-headline mb-8">Privacy Policy</h1>
        <p className="text-lg text-muted-foreground">Last updated: December 30, 2026</p>

        <p className="italic text-muted-foreground mt-4">
          Platinum Showcase is an independent, fan-made project and is not affiliated with, endorsed by, or
          sponsored by Sony Interactive Entertainment.
        </p>

        <p>
          This Privacy Policy explains what personal data we collect, why we collect it, how long we keep it,
          and the rights you have over it when you use Platinum Showcase (the &ldquo;Service&rdquo;).
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">1. Data controller</h2>
        <p>
          The Service is operated by <strong>My Platinum Showcase</strong>, reachable at{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          . For any question about this policy or the treatment of your data, contact us at that address.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">2. Data we collect</h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong>Account data</strong>: your email address, username, and a hashed password (the password
            itself is never stored in readable form).
          </li>
          <li>
            <strong>Google sign-in data</strong> (only if you log in with Google): your name, email address and
            profile picture as provided by Google.
          </li>
          <li>
            <strong>Profile and content</strong>: your bio, avatar, profile links, and the trophy entries
            (including their images) that you submit.
          </li>
          <li>
            <strong>Two-factor authentication data</strong>: a secret key used to generate your one-time codes
            (only if you enable 2FA).
          </li>
          <li>
            <strong>Technical data</strong>: your IP address and basic request data, used for security,
            rate limiting and to keep the Service available.
          </li>
          <li>
            <strong>Push notification data</strong> (only if you enable browser push): the endpoint and
            encryption keys your browser generates for this device. We store them to deliver notifications
            through your browser&apos;s push service (such as Google, Mozilla or Apple) and delete them when
            you turn push off on that device or delete your account.
          </li>
        </ul>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">3. Purposes and legal bases</h2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong>Providing the Service</strong> (creating your account, publishing your trophies, leaderboards,
            notifications) &mdash; necessary for the performance of the contract with you.
          </li>
          <li>
            <strong>Security and rate limiting</strong> (preventing abuse and fraud) &mdash; our legitimate
            interest in keeping the Service safe.
          </li>
          <li>
            <strong>Anonymised analytics</strong> (understanding how the Service is used) &mdash; our legitimate
            interest in improving it.
          </li>
        </ul>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">4. Cookies and analytics</h2>
        <p>
          The Service does not use tracking cookies. We measure aggregated, anonymous statistics with a
          privacy-friendly analytics tool that does not use cookies, does not collect personal data and does not
          track you across websites. This is why no cookie consent banner is required.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">5. How long we keep your data</h2>
        <p>
          We keep your account data for as long as your account exists. You can delete your account at any time
          from your settings, which removes your personal data. Backups are kept only for a limited time for
          operational recovery.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">
          6. Service providers and international transfers
        </h2>
        <p>
          We use reputable third-party service providers to operate the Service, for instance for hosting and
          infrastructure, email delivery, security, and analytics. They act as our data processors under data
          processing agreements and only process personal data on our instructions.
        </p>
        <p>
          Some of these providers may process data outside the European Economic Area. Where that happens, we
          rely on appropriate safeguards such as the European Commission&apos;s Standard Contractual Clauses or an
          adequacy decision.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">7. Your rights</h2>
        <p>You have the right to:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>Access, rectify or erase your personal data.</li>
          <li>Restrict or object to processing, and request data portability.</li>
          <li>Withdraw consent at any time, where processing is based on consent.</li>
          <li>Lodge a complaint with your local supervisory authority (in Spain, the AEPD).</li>
        </ul>
        <p>
          To exercise any of these rights, contact us at{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          . Most of them (including account deletion) can also be done directly from your account settings.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">8. Children</h2>
        <p>
          The Service is not directed to children under 13, and we do not knowingly collect personal data from
          them.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">9. Changes to this policy</h2>
        <p>
          We may update this Privacy Policy from time to time. We will post any changes on this page and update
          the &ldquo;Last updated&rdquo; date above.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">Contact</h2>
        <p>
          Questions about this policy:{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
        </p>
      </div>
    </div>
  );
}
