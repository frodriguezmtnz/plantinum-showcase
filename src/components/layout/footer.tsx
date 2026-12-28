import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { KoFiLink } from "@/components/shared/kofi-link";
import { Heart } from "lucide-react";

const footerLinks = [
  { href: "/games", label: "Games" },
  { href: "/about", label: "About" },
  { href: "/faq", label: "FAQ" },
  { href: "/pricing", label: "Pricing" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
];

export function Footer() {
  return (
    <footer className="footer-shell mt-12">
      <div className="container flex flex-col items-center gap-6 py-8 text-center md:py-12">
        <div className="flex flex-col items-center gap-2">
          <Logo />
          <p className="text-sm flex items-center gap-1.5">
            Built with <Heart className="footer-heart h-3.5 w-3.5" aria-hidden /> for PlayStation fans.
          </p>
        </div>

        <div className="footer-support">
          <p className="footer-support-copy">
            <Heart className="h-3.5 w-3.5" aria-hidden />
            <span>No ads, no pay-to-win. Enjoying the board? The tip jar keeps the servers humming.</span>
          </p>
          <KoFiLink placement="footer" className="metal-frame footer-support-cta">
            Leave a tip on Ko-fi
          </KoFiLink>
        </div>

        <nav
          className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3"
          aria-label="Footer"
        >
          {footerLinks.map((link) => (
            <Link key={link.href} href={link.href} className="footer-link text-sm">
              {link.label}
            </Link>
          ))}
        </nav>

        <p className="footer-disclaimer max-w-2xl text-xs leading-relaxed">
          Game data provided by{' '}
          <a
            href="https://www.igdb.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            IGDB.com
          </a>{' '}
          and{' '}
          <a
            href="https://rawg.io/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            RAWG
          </a>
          .
        </p>

        <p className="footer-disclaimer max-w-2xl text-xs leading-relaxed">
          Platinum Showcase is an independent, fan-made project and is not affiliated
          with, endorsed by, or sponsored by Sony Interactive Entertainment. All
          trademarks and game content belong to their respective owners.
        </p>

        <div className="footer-divider w-full pt-6 text-center text-sm">
          &copy; {new Date().getFullYear()} Platinum Showcase. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
