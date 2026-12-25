import type { Metadata } from "next";
import { undoImportAction } from "@/app/actions/import";
import { EntryNav, ViewerNote } from "@/components/entry-nav";
import { ActionButton } from "@/components/form";
import { ImportForm } from "@/components/import-form";
import { formatMoment } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { listAccounts } from "@/server/accounts";
import { listImports } from "@/server/import";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Import cheques" };

const some = (count: number) => (count === 1 ? "1 cheque" : `${count} cheques`);

export default async function ImportPage() {
  const member = await requireMember();
  const { business } = member;
  const writable = can(member.role, "cheques.write");
  const [accounts, imports] = writable ? await Promise.all([listAccounts(member), listImports(member)]) : [[], []];
  return (
    <div className="page entry-page">
      <header className="page-head">
        <div>
          <h1>Add cheques from a file</h1>
          <p className="lead">Bring in the list you already keep.</p>
        </div>
        <EntryNav current="import" />
      </header>
      {writable ? (
        <>
          <ImportForm clearingDays={business.clearingDays} accounts={accounts.map(({ id, name }) => ({ id, name }))} isDemo={business.isDemo} />
          {imports.length > 0 && (
            <section className="section">
              <div className="section-head"><h2>Imported in the last 30 days</h2></div>
              <ul className="lines">
                {imports.map((batch) => (
                  <li key={batch.batchId}>
                    <div>
                      <strong>{some(batch.total)}</strong>
                      <div className="soft">{batch.by}, {formatMoment(batch.at, business.timeZone)}</div>
                    </div>
                    {batch.untouched > 0 ? (
                      <ActionButton
                        action={undoImportAction} values={{ batchId: batch.batchId }} className="button small"
                        confirm={{
                          title: `Take ${some(batch.untouched)} back out?`, yes: "Take them out",
                          text: batch.untouched === batch.total ? "They are deleted from the register. You can import the file again." : `${some(batch.total - batch.untouched)} from this file stay, because someone has worked on them since.`,
                        }}
                      >
                        Take back
                      </ActionButton>
                    ) : <span className="soft">all in use</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : <ViewerNote />}
    </div>
  );
}
