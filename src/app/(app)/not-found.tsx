import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Not in the register" };

export default function NotInRegister() {
  return (
    <div className="page">
      <div className="empty">
        <h1>This is not in the register</h1>
        <p className="lead">It may have been deleted, or it belongs to another business. The history says who deleted what, and when.</p>
        <div className="row">
          <Link href="/cheques" className="button primary">All cheques</Link>
          <Link href="/history" className="button">History</Link>
        </div>
      </div>
    </div>
  );
}
