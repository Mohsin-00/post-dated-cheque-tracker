"use client";

import { Failed } from "@/components/failed";

export default function PageError(props: { error: unknown; retry: () => void }) {
  return (
    <div className="page">
      <div className="empty">
        <h1>This page could not be opened</h1>
        <Failed {...props} />
      </div>
    </div>
  );
}
