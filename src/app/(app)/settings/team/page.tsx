import type { Metadata } from "next";
import { cancelInviteAction } from "@/app/actions/register";
import { ActionButton } from "@/components/form";
import { InviteButton, MemberButton } from "@/components/settings-forms";
import { formatDate, todayIn } from "@/lib/dates";
import { can, ROLE_LABEL, ROLE_SUMMARY, ROLES } from "@/lib/permissions";
import { requireMember } from "@/server/session";
import { INVITE_DAYS, listOpenInvites, listTeam } from "@/server/team";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const member = await requireMember();
  const owner = can(member.role, "team.manage");
  const [team, invites] = await Promise.all([listTeam(member), owner ? listOpenInvites(member) : []]);
  const day = (moment: Date) => formatDate(todayIn(member.business.timeZone, moment));
  return (
    <>
      <ul className="lines">
        {team.map((person) => (
          <li key={person.id}>
            <div>
              <strong>{person.name}</strong>{person.id === member.user.id && <span className="soft"> (you)</span>}
              <div className="soft">{member.business.isDemo ? "A made-up person" : person.email}, since {day(person.joinedAt)}</div>
            </div>
            <div className="row">
              <span>{ROLE_LABEL[person.role]}</span>
              {owner && <MemberButton userId={person.id} name={person.name} role={person.role} />}
            </div>
          </li>
        ))}
        {invites.map((invite) => (
          <li key={invite.id}>
            <div>
              <strong>{invite.forName}</strong>
              <div className="soft">Invited, link works until {day(invite.expiresAt)}</div>
            </div>
            <div className="row">
              <span className="soft">{ROLE_LABEL[invite.role]}</span>
              <ActionButton action={cancelInviteAction} values={{ id: invite.id }} className="text-button">Cancel invite</ActionButton>
            </div>
          </li>
        ))}
      </ul>
      {owner && <div style={{ marginTop: 22 }}><InviteButton by={member.user.name} days={INVITE_DAYS} /></div>}
      <section className="section">
        <div className="section-head"><h2>What each role can do</h2></div>
        <dl className="facts">
          {ROLES.map((role) => [<dt key={role}>{ROLE_LABEL[role]}</dt>, <dd key={`${role}-text`}>{ROLE_SUMMARY[role]}</dd>])}
        </dl>
      </section>
    </>
  );
}
