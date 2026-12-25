import type { ReactElement } from "react";
import { STATUS_LABEL, type Status } from "@/lib/cheque";

/* Each status has its own shape as well as its own words, so none depends on colour. */
const SHAPES: Record<Status, ReactElement> = {
  in_hand: <path d="M1.5 4h13v8h-13z" />,
  deposited: <path d="M8 1.5v8M4.8 6.4 8 9.6l3.2-3.2M2 13.5h12" />,
  passed_on: <path d="M1.5 8h12M9.6 4.1 13.5 8l-3.9 3.9" />,
  issued: <circle cx="8" cy="8" r="5.5" />,
  cleared: <path d="m2 8.6 4 4L14 4" />,
  bounced: <path d="M5.4 2.2 2 5.6 5.4 9M2.4 5.6H10a3.9 3.9 0 0 1 0 7.8H6" />,
  settled: <path d="M5.4 1.7 2 5.1l3.4 3.4M2.4 5.1h8.1M6 12l2.4 2.4 5.1-5.6" />,
  returned: <path d="M14.5 8h-12M6.4 4.1 2.5 8l3.9 3.9" />,
  cancelled: <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />,
};

const QUIET: Status[] = ["returned", "cancelled"];

export function StatusMark({ status }: { status: Status }) {
  const tone = status === "bounced" || status === "settled" ? status : QUIET.includes(status) ? "quiet" : "";
  return (
    <span className={`status ${tone}`}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {SHAPES[status]}
      </svg>
      {STATUS_LABEL[status]}
    </span>
  );
}
