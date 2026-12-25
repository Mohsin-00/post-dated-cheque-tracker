import type { Metadata } from "next";
import Link from "next/link";
import { Lone } from "@/components/lone";

export const metadata: Metadata = { title: "No such page" };

export default function NotFound() {
  return (
    <Lone stamp="Not found" title="There is no page at this address">
      <p>It may be mistyped, or the link is an old one.</p>
      <p><Link href="/">Go to the start</Link></p>
    </Lone>
  );
}
