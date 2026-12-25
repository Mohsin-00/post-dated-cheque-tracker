import Link from "next/link";
import type { ReactNode } from "react";
import { ChequeFace } from "@/components/cheque-face";
import { Brand } from "@/components/icons";

export default function GateLayout({ children }: { children: ReactNode }) {
  return (
    <div className="gate">
      <main className="gate-form">
        <Link href="/" className="brand"><Brand /></Link>
        {children}
      </main>
      <aside className="gate-side" aria-hidden="true">
        <h2>Know before the bank does.</h2>
        <p>Every cheque you hold, every cheque you have written, and the first day the two would not add up.</p>
        <div className="gate-cheque">
          <ChequeFace
            bank="United Bank (UBL)" date="2027-01-15" payTo="Bagh Street Fabrics" from="Javed & Sons" amount={240_000_00}
            chequeNo="00638137" money={{ currency: "PKR", grouping: "lakh" }} stamp={{ text: "Bounced", tone: "red" }}
          />
        </div>
      </aside>
    </div>
  );
}
