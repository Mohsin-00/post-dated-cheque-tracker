"use client";

import { Failed } from "@/components/failed";
import "@/styles/base.css";
import "@/styles/controls.css";
import "@/styles/pages.css";

export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>Could not be opened</title>
        <main className="lone">
          <h1>This page could not be opened</h1>
          <Failed {...props} />
        </main>
      </body>
    </html>
  );
}
