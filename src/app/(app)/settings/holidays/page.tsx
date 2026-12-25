import type { Metadata } from "next";
import { HolidayForm, RemoveHolidayButton } from "@/components/settings-forms";
import { formatHoliday } from "@/lib/calendar";
import { formatLongDate } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { requireMember } from "@/server/session";
import { listHolidays } from "@/server/settings";

export const metadata: Metadata = { title: "Bank holidays" };

export default async function HolidaysPage() {
  const member = await requireMember();
  const holidays = await listHolidays(member);
  const owner = can(member.role, "settings.manage");
  return (
    <>
      <p className="lead soft" style={{ marginBottom: 22 }}>
        No cheque goes in or clears on these days, and the cover check counts around them. Public holidays with a fixed date are filled in for you.
        Add Eid and the others once your central bank announces them.
      </p>
      {holidays.length === 0 ? (
        <p className="soft">No bank holidays yet.</p>
      ) : (
        <ul className="lines">
          {holidays.map(({ day, name, next }) => (
            <li key={day}>
              <span><strong>{name}</strong> <span className="soft">{day.length === 5 && next ? `${formatHoliday(day)}, next on ${formatLongDate(next)}` : next ? formatLongDate(day) : `${formatHoliday(day)}, passed`}</span></span>
              {owner && <RemoveHolidayButton day={day} />}
            </li>
          ))}
        </ul>
      )}
      {owner && (
        <section className="section">
          <div className="section-head"><h2>Add a holiday</h2></div>
          <HolidayForm />
        </section>
      )}
    </>
  );
}
