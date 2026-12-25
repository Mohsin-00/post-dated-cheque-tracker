import "server-only";
import { STATUSES, type Status } from "@/lib/cheque";
import { isIsoDate } from "@/lib/dates";
import type { ChequeFilter } from "./cheques";

/** The part of the address after the question mark. */
export type Search = Record<string, string | undefined>;

/** Reads the register's filters. The list and the files exported from it use the same ones. */
export function readFilter(search: Search): ChequeFilter {
  // A search looks at every cheque. Otherwise the register opens on the ones still to be dealt with.
  const status = (search.status || (search.q ? "all" : "open")) as Status | "open" | "all";
  return {
    direction: search.type === "received" || search.type === "issued" ? search.type : undefined,
    status: status !== "all" && (status === "open" || STATUSES.includes(status)) ? status : undefined,
    search: search.q?.slice(0, 80) || undefined,
    personId: search.person || undefined,
    from: isIsoDate(search.from) ? search.from : undefined,
    to: isIsoDate(search.to) ? search.to : undefined,
    newestFirst: search.sort === "newest",
  };
}
