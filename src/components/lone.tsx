import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "./icons";

/** A page with one thing to say. */
export function Lone({ stamp, title, children }: { stamp?: string; title: string; children: ReactNode }) {
  return (
    <main className="lone">
      <Link href="/" className="brand"><Brand /></Link>
      {stamp && <span className="stamp">{stamp}</span>}
      <h1>{title}</h1>
      {children}
    </main>
  );
}
