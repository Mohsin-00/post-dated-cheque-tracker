import Link from "next/link";

const WAYS = [
  { key: "one", href: "/cheques/new", label: "One cheque" },
  { key: "series", href: "/cheques/series", label: "Monthly cheques" },
  { key: "import", href: "/import", label: "From a file" },
] as const;

export function EntryNav({ current }: { current: (typeof WAYS)[number]["key"] }) {
  return (
    <nav className="choice" aria-label="Ways to add cheques">
      {WAYS.map((way) => (
        <Link key={way.key} href={way.href} aria-current={way.key === current ? "page" : undefined}>{way.label}</Link>
      ))}
    </nav>
  );
}

export function ViewerNote() {
  return <p className="note">Your role lets you look, print and export. Ask the owner if you need to add or change cheques.</p>;
}
