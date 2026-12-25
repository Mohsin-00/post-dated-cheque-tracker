import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ChequeFace } from "@/components/cheque-face";
import { FrontCheck } from "@/components/front-check";
import { DemoButton } from "@/components/gate-forms";
import { Brand } from "@/components/icons";
import { RegisterProvider } from "@/components/money";
import { RecordKey, RecordStrip } from "@/components/record";
import { bankingDayFrom, holidayDates, nextBankingDay, type BankCalendar } from "@/lib/calendar";
import { dueDate } from "@/lib/cheque";
import { COUNTRIES, COUNTRY_CODES } from "@/lib/countries";
import { formatDate, formatDayMonth, formatLongDate, todayIn, weekday, WEEKDAYS, type IsoDate } from "@/lib/dates";
import { frontExample } from "@/lib/front-example";
import { amountInWords, formatMoney, formatNumber, type MoneyStyle } from "@/lib/money";
import { summariseRecord } from "@/lib/record";
import { buildDemo, DEMO_ACCOUNTS, DEMO_BUSINESS, DEMO_PEOPLE, type DemoCheque, type DemoPerson } from "@/server/demo-data";
import { getMember } from "@/server/session";

const SOURCE = "https://github.com/Mohsin-00/post-dated-cheque-tracker";
const STYLE: MoneyStyle = { currency: "PKR", grouping: "lakh" };
const money = (minor: number) => formatMoney(minor, STYLE);

export default async function FrontPage() {
  const member = await getMember();
  if (member && !member.business.isDemo) redirect("/diary");

  // The page shows the same made-up shop as the demo, on the same days.
  const country = COUNTRIES.PK;
  const today = todayIn(country.timeZone);
  const calendar: BankCalendar = { closedWeekdays: country.closedWeekdays, holidays: holidayDates(country.holidays.map(([day]) => day), today) };
  const cheques = buildDemo(today, calendar);
  const series = cheques.filter((cheque) => cheque.person === "noor");
  const returned = cheques.find((cheque) => cheque.state.supplierClaim === "open")!;
  const depositDay = nextBankingDay(today, calendar);

  return (
    <div className="front">
      <div className="front-top">
        <header className="front-nav">
          <span className="brand"><Brand /></span>
          {member ? <Link href="/diary">Back to the demo</Link> : <Link href="/sign-in">Sign in</Link>}
          <Link href="/sign-up" className={`button ${member ? "wide-only" : ""}`}>Open a register</Link>
        </header>
        <main className="front-hero">
          <RegisterProvider
            info={{
              businessName: DEMO_BUSINESS, money: STYLE, today, dialCode: country.dialCode,
              closedWeekdays: country.closedWeekdays, holidays: [...calendar.holidays],
            }}
          >
            <FrontCheck example={frontExample(today, calendar)}>
              <div className="front-lead">
                <p>
                  Postdated is a register for the cheques you hold and the ones you write. It checks every day ahead and tells you whether
                  your own will still be paid.
                </p>
                <div className="front-start">
                  <DemoButton className="button marker">Try the demo</DemoButton>
                  <span>A made-up shop. No sign-up.</span>
                </div>
              </div>
            </FrontCheck>
          </RegisterProvider>
        </main>
      </div>

      <section className="front-days">
        <header>
          <h2>Pages from a fabric shop&rsquo;s register</h2>
          <p>{DEMO_BUSINESS} and everyone who pays it are made up. The register is real, and in the demo you can turn these pages yourself.</p>
        </header>

        <Entry day={series[0]!.givenOn} title="Twelve cheques, typed once">
          <p>Noor Cloth House hands over a year of cheques. The shop types in the first one, and the register fills in the other eleven numbers and dates.</p>
          <p>If a date falls on a day the banks are closed, it says when the cheque can really go in.</p>
          <Twelve cheques={series} calendar={calendar} />
        </Entry>

        <Entry day={series[0]!.givenOn} title="A photo, without the account number">
          <p>Drag across the number on your phone and it is gone before the photo is saved. The original never leaves the phone.</p>
          <figure className="front-photo">
            <Image src="/sample-cheque.jpg" width={1600} height={1000} sizes="(max-width: 860px) 100vw, 680px" alt="Photo of a made-up cheque with the account number blacked out in two places" />
            <span className="cover-box" style={{ left: "10%", top: "60.6%", width: "27%", height: "7%" }} />
            <span className="cover-box selected" style={{ left: "43.2%", top: "75%", width: "19.6%", height: "6.2%" }}><i /></span>
          </figure>
        </Entry>

        <Entry day={returned.state.bouncedOn!} title="A cheque you passed on comes back">
          <p>
            {DEMO_PEOPLE[returned.person].name} paid with a cheque, and the shop used it to pay {DEMO_PEOPLE[returned.passedTo!].name}. Now it has bounced.
          </p>
          <p>The register still knows where it has been. It writes down both debts, and counts the one you owe in your cover check.</p>
          <Returned cheque={returned} />
        </Entry>

        <Entry day={depositDay} title="The deposit list, printed the night before">
          <p>Every cheque that can go in on the next bank day, with the total in figures and in words. Print it, send it on WhatsApp or save it as a PDF.</p>
          <DepositSheet cheques={cheques.filter((cheque) => cheque.state.status === "in_hand" && dueDate(cheque.state) <= depositDay)} day={depositDay} />
        </Entry>

        <Entry title="Know who pays on time">
          <p>One mark for every cheque that has run its course. Look at it before you accept the next one.</p>
          <Records cheques={cheques} />
        </Entry>
      </section>

      <section className="front-more">
        <div>
          <h2>Also in the register</h2>
          <dl>
            <div><dt>Owner, staff, viewer</dt><dd>Staff add and update cheques. A viewer looks, prints and exports, but changes nothing. You invite people with a link.</dd></div>
            <div><dt>History</dt><dd>Who changed what, and when. The last step on a cheque can be taken back, and the history shows that too.</dd></div>
            <div><dt>Excel, CSV and PDF</dt><dd>Bring in the list you already keep, whatever its columns are called. Take the register out again whenever you like.</dd></div>
            <div><dt>WhatsApp</dt><dd>Reminders and requests to wait are written for you. You read them, change them if you want, and send them yourself.</dd></div>
            <div><dt>Bank days</dt><dd>Weekends and public holidays are left out of the count. Add the ones your bank announces late.</dd></div>
            <div><dt>Your currency</dt><dd>Rupees in lakhs, dirhams, riyals, shillings, pounds. {COUNTRY_CODES.length} countries to start from, each with its own bank days.</dd></div>
            <div><dt>Not connected to your bank</dt><dd>You type in the balance now and then. The register adds and takes away every cheque that clears after that.</dd></div>
          </dl>
        </div>
      </section>

      <footer className="front-end">
        <div>
          <h2>Know before the bank does.</h2>
          <div className="row">
            <DemoButton className="button marker">Try the demo</DemoButton>
            <Link href="/sign-up" className="button">Open a register</Link>
          </div>
          <p className="front-foot">
            <span className="brand"><Brand /></span>
            <span>The shop, its customers and every cheque on this page are made up.</span>
            <a href={SOURCE}>Source code</a>
          </p>
        </div>
      </footer>
    </div>
  );
}

/** One page of the diary: the day in the margin, what happened, and what the register shows. The last child is the exhibit. */
function Entry({ day, title, children }: { day?: IsoDate; title: string; children: ReactNode[] }) {
  const [dayName, number, month] = day ? formatLongDate(day).split(" ") : [];
  return (
    <article className="entry">
      {day ? <time dateTime={day}><b>{number}</b>{month}<span>{dayName}</span></time> : <div className="any-day">Any day</div>}
      <div className="entry-text">
        <h3>{title}</h3>
        {children.slice(0, -1)}
      </div>
      <div className="entry-show">{children.at(-1)}</div>
    </article>
  );
}

function Twelve({ cheques, calendar }: { cheques: DemoCheque[]; calendar: BankCalendar }) {
  const first = cheques[0]!;
  return (
    <div className="twelve">
      <div className="bundle">
        <ChequeFace
          bank={first.bank} date={first.chequeDate} payTo={DEMO_BUSINESS} from={DEMO_PEOPLE[first.person].name}
          amount={first.amount} chequeNo={first.chequeNo} money={STYLE}
        />
      </div>
      <ol>
        {cheques.map((cheque) => {
          const opens = bankingDayFrom(cheque.chequeDate, calendar);
          return (
            <li key={cheque.chequeNo}>
              <span className="num">{cheque.chequeNo}</span>
              <span className="num">{formatDate(cheque.chequeDate)}</span>
              {opens !== cheque.chequeDate && <span className="soft">{WEEKDAYS[weekday(cheque.chequeDate)]}, so {formatDayMonth(opens)}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Returned({ cheque }: { cheque: DemoCheque }) {
  const customer = DEMO_PEOPLE[cheque.person].name;
  const supplier = DEMO_PEOPLE[cheque.passedTo!].name;
  return (
    <div className="returned">
      <ol className="trail came-back">
        <li><b>{customer}</b><span className="soft">wrote it, {cheque.bank}</span></li>
        <li><b>{DEMO_BUSINESS}</b><span className="soft">received {formatDate(cheque.givenOn)}</span></li>
        <li><b>{supplier}</b><span className="soft">had it from {formatDate(cheque.state.passedOn!)}</span></li>
        <li><span className="stamp">Bounced</span></li>
      </ol>
      <div className="debts">
        <div className="debt"><strong>{customer} owes you {money(cheque.amount)}</strong></div>
        <div className="debt"><strong>You owe {supplier} {money(cheque.amount)}</strong></div>
      </div>
    </div>
  );
}

function DepositSheet({ cheques, day }: { cheques: DemoCheque[]; day: IsoDate }) {
  const account = DEMO_ACCOUNTS[0];
  const total = cheques.reduce((sum, cheque) => sum + cheque.amount, 0);
  return (
    <div className="sheet">
      <div className="sheet-head">
        <strong>{DEMO_BUSINESS}</strong>
        <span>Cheques for deposit, {formatLongDate(day)}</span>
        <span className="soft">Into {account.name}, {account.bank}, ending {account.lastDigits}</span>
      </div>
      <table className="ledger">
        <thead><tr><th>Cheque</th><th>From</th><th className="end">Amount</th></tr></thead>
        <tbody>
          {cheques.map((cheque) => (
            <tr key={cheque.chequeNo}>
              <td className="num">{cheque.chequeNo}</td>
              <td>{DEMO_PEOPLE[cheque.person].name}<span className="sub">{cheque.bank}</span></td>
              <td className="end num">{formatNumber(cheque.amount, STYLE)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={2}>{cheques.length} cheques</td><td className="end num">{money(total)}</td></tr></tfoot>
      </table>
      <p>{amountInWords(total, STYLE)}</p>
      <div className="sheet-sign" aria-hidden="true"><span>Prepared by</span><span>Bank stamp and date</span></div>
    </div>
  );
}

function Records({ cheques }: { cheques: DemoCheque[] }) {
  const people: DemoPerson[] = ["noor", "curtain", "hamza", "rafiq", "javed"];
  return (
    <div className="records">
      <table className="ledger">
        <thead><tr><th>Customer</th><th>So far</th><th className="end">On time</th></tr></thead>
        <tbody>
          {people.map((person) => {
            const record = summariseRecord(
              cheques.filter((cheque) => cheque.direction === "received" && cheque.person === person)
                .map((cheque) => ({ ...cheque.state, amount: cheque.amount })),
            );
            return (
              <tr key={person}>
                <td>{DEMO_PEOPLE[person].name}</td>
                <td><RecordStrip recent={record.recent} /></td>
                <td className={`end nowrap ${record.bounced > 0 ? "short" : ""}`}>
                  {record.bounced > 0 ? `${record.bounced} of ${record.finished} bounced` : `${record.onTime} of ${record.finished}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <RecordKey />
    </div>
  );
}
