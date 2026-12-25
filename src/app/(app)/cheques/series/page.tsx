import type { Metadata } from "next";
import { EntryNav, ViewerNote } from "@/components/entry-nav";
import { SeriesForm } from "@/components/series-form";
import { can } from "@/lib/permissions";
import { entryOptions } from "@/server/entry";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Add monthly cheques" };

export default async function SeriesPage() {
  const member = await requireMember();
  return (
    <div className="page entry-page">
      <header className="page-head">
        <div>
          <h1>Add monthly cheques</h1>
          <p className="lead">Type the first one. The numbers run on and the dates move a month at a time.</p>
        </div>
        <EntryNav current="series" />
      </header>
      {can(member.role, "cheques.write") ? <SeriesForm options={await entryOptions(member)} today={member.today} /> : <ViewerNote />}
    </div>
  );
}
