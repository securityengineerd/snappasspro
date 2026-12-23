const LINK_CLASS =
  "rounded-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background";

type FooterLinkProps = {
  href: string;
  children: React.ReactNode;
};

function FooterLink({ href, children }: FooterLinkProps) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
      {children}
    </a>
  );
}

/** Site-wide attribution footer: "SnapPro inspired by SnapPass, created by Joshua Marcum". */
export function SiteFooter() {
  return (
    <footer className="mt-10 text-center text-xs text-muted">
      <p>
        <FooterLink href="https://github.com/securityengineerd/snappasspro">SnapPro</FooterLink>{" "}
        inspired by{" "}
        <FooterLink href="https://github.com/pinterest/snappass">SnapPass</FooterLink>, created by{" "}
        <FooterLink href="https://jmarcum.com">Joshua Marcum</FooterLink>
      </p>
    </footer>
  );
}
