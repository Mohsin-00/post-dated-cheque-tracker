import type { CustomerRecord } from "@/lib/record";

const WORDS = { on_time: "on time", late: "late", bounced: "bounced" } as const;
const CLASS = { on_time: undefined, late: "late", bounced: "bounced" } as const;

/** One mark per finished cheque, oldest first: full for on time, half for late, low and red for bounced. */
export function RecordStrip({ recent, large = false }: { recent: CustomerRecord["recent"]; large?: boolean }) {
  if (recent.length === 0) return <span className="soft">none yet</span>;
  const counts = (["on_time", "late", "bounced"] as const).map((kind) => [recent.filter((item) => item === kind).length, WORDS[kind]] as const).filter(([count]) => count > 0);
  return (
    <span className={`strip ${large ? "large" : ""}`} role="img" aria-label={`Last ${recent.length}: ${counts.map(([count, words]) => `${count} ${words}`).join(", ")}`}>
      {recent.map((outcome, index) => <i key={index} className={CLASS[outcome]} />)}
    </span>
  );
}

export function RecordKey() {
  return (
    <p className="strip-key">
      <span><span className="strip"><i /></span>cleared on time</span>
      <span><span className="strip"><i className="late" /></span>late, asked us to wait</span>
      <span><span className="strip"><i className="bounced" /></span>bounced</span>
    </p>
  );
}
