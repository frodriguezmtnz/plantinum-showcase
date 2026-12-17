import { type Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Terms of Service | Platinum Showcase',
  alternates: { canonical: '/terms' },
};

const CONTACT_EMAIL = 'myplatinumshowcase@gmail.com';

export default function TermsPage() {
  return (
    <div className="container max-w-3xl py-8 md:py-12">
      <div className="mx-auto">
        <h1 className="text-4xl font-bold font-headline mb-8">Terms of Service</h1>
        <p className="text-lg text-muted-foreground">Last updated: December 11, 2026</p>

        <p className="italic text-muted-foreground mt-4">
          Platinum Showcase is an independent, fan-made project and is not affiliated with, endorsed by, or
          sponsored by Sony Interactive Entertainment.
        </p>

        <p>
          These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and use of the Platinum Showcase
          website (the &ldquo;Service&rdquo;), operated by <strong>My Platinum Showcase</strong>. By creating an
          account or using the Service you agree to these Terms.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">1. Accounts</h2>
        <p>
          You are responsible for keeping your credentials safe and for everything that happens under your
          account. Provide accurate information and keep it current. You may not share your account or create
          more than one account per person.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">2. Your content</h2>
        <p>
          The Service lets you upload trophy entries and images (&ldquo;Content&rdquo;). You keep ownership of
          your Content and grant us a license to store, display and distribute it on and through the Service.
          You represent that your Content is yours or that you have the right to post it, and that it does not
          violate the rights of any third party.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">3. Rules of conduct</h2>
        <p>You agree not to:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>Upload content that is unlawful, false, misleading, or that you do not have the right to post.</li>
          <li>Upload content that infringes copyright or any other third-party right.</li>
          <li>Harass, abuse, or impersonate others, or misrepresent trophy entries as your own.</li>
          <li>Use automated means (scraping, bots) that disrupt the Service.</li>
          <li>Attempt to breach the security of the Service or of other users.</li>
        </ul>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">4. Moderation</h2>
        <p>
          We may review, remove or hide Content that we believe violates these Terms, and restrict or terminate
          accounts that repeatedly break the rules. Spoilers must be marked as such using the provided
          controls.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">5. Termination</h2>
        <p>
          You may delete your account at any time from your settings. We may suspend or terminate your access if
          you breach these Terms, without prior notice.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">6. Intellectual property</h2>
        <p>
          &ldquo;PlayStation&rdquo;, &ldquo;PS5&rdquo;, &ldquo;PS4&rdquo;, &ldquo;PS3&rdquo;, the PlayStation
          logo, and related marks are trademarks of Sony Interactive Entertainment Inc. All game titles, logos,
          screenshots and related imagery are the property of their respective publishers and developers. Their
          use on this site is for identification and informational purposes only and does not imply any
          affiliation or endorsement.
        </p>
        <p>
          If you are a rights holder and believe that content on this site infringes your rights, contact us and
          we will review and remove it promptly.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">7. Disclaimer and liability</h2>
        <p>
          The Service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;, without warranties of any
          kind. To the maximum extent permitted by law, we are not liable for indirect or consequential damages
          arising from your use of the Service or from user-generated Content.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">8. Changes to these Terms</h2>
        <p>
          We may update these Terms from time to time. Continued use of the Service after changes are posted
          constitutes acceptance of the updated Terms.
        </p>

        <h2 className="text-2xl font-bold font-headline mt-12 mb-4">Contact</h2>
        <p>
          Questions about these Terms:{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
        </p>
      </div>
    </div>
  );
}
