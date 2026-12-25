import { bankingDayFrom, addBankingDays, type BankCalendar } from "@/lib/calendar";
import { applyStep, type ChequeState, type ChequeStep, type Direction } from "@/lib/cheque";
import { addDays, addMonths, type IsoDate } from "@/lib/dates";
import { buildSeries } from "@/lib/series";

/*
 * The made-up shop behind the demo. Dates are counted from today, so the demo never goes stale,
 * and every cheque goes through the same rules as a real one.
 */

export const DEMO_BUSINESS = "Bagh Street Fabrics";

export const DEMO_USERS = [
  { role: "owner", name: "Salman Qureshi" },
  { role: "staff", name: "Hina Yousaf" },
  { role: "viewer", name: "Adeel Rauf" },
] as const;

type DemoRole = (typeof DEMO_USERS)[number]["role"];

export const DEMO_ACCOUNTS = [
  { key: "main", name: "Shop account", bank: "Meezan Bank", lastDigits: "4417", balance: 612_000_00, isMain: true },
  { key: "second", name: "Savings", bank: "Habib Bank (HBL)", lastDigits: "0926", balance: 85_000_00, isMain: false },
] as const;

/** Phone numbers are left empty on purpose: any number we made up could belong to someone. */
export const DEMO_PEOPLE = {
  noor: { name: "Noor Cloth House", kind: "customer", note: "Pays on the 10th. Twelve cheques handed over together." },
  madina: { name: "Madina Garments", kind: "customer", note: null },
  javed: { name: "Javed & Sons", kind: "customer", note: "Call before depositing." },
  curtain: { name: "City Curtain Centre", kind: "customer", note: null },
  rafiq: { name: "Rafiq Tailoring Supplies", kind: "customer", note: null },
  uniforms: { name: "Blue Star Uniforms", kind: "customer", note: "School season, larger orders from January." },
  hamza: { name: "Hamza Fabrics", kind: "customer", note: null },
  dyeing: { name: "Ravi Dyeing Works", kind: "supplier", note: null },
  thread: { name: "Indus Thread Mills", kind: "supplier", note: "Will wait up to a week if asked in good time." },
  packaging: { name: "Shalimar Packaging", kind: "supplier", note: null },
  landlord: { name: "Chaudhry Estate (shop rent)", kind: "supplier", note: "Rent due on the 5th." },
} as const;

export type DemoPerson = keyof typeof DEMO_PEOPLE;

type DemoStep = ChequeStep extends infer S ? (S extends { type: "pass_on" } ? { type: "pass_on"; on: IsoDate; to: DemoPerson } : S) : never;

interface DemoSpec {
  direction: Direction;
  person: DemoPerson;
  chequeNo: string;
  bank: string;
  amount: number;
  chequeDate: IsoDate;
  givenOn: IsoDate;
  reference?: string;
  series?: string;
  steps?: { step: DemoStep; by?: DemoRole }[];
}

export interface DemoCheque extends DemoSpec {
  state: ChequeState;
  passedTo: DemoPerson | null;
  /** The steps it went through, with what each one changed. */
  log: { action: string; on: IsoDate; by: DemoRole; before: ChequeState; patch: Partial<ChequeState> }[];
}

export function buildDemo(today: IsoDate, calendar: BankCalendar): DemoCheque[] {
  const day = (offset: number) => addDays(today, offset);
  const open = (offset: number) => bankingDayFrom(day(offset), calendar);
  const rs = (amount: number) => amount * 100;
  const specs: DemoSpec[] = [];

  /** Deposited on its date and cleared two banking days later, unless the result is still to come. */
  const throughBank = (date: IsoDate, result: "clear" | "bounce" = "clear"): NonNullable<DemoSpec["steps"]> => {
    const deposited = bankingDayFrom(date, calendar);
    const answered = addBankingDays(deposited, 2, calendar);
    if (deposited > today) return [];
    const steps: NonNullable<DemoSpec["steps"]> = [{ step: { type: "deposit", on: deposited, accountId: "main" } }];
    if (answered <= today) {
      steps.push({ step: result === "clear" ? { type: "clear", on: answered } : { type: "bounce", on: answered, reason: "Not enough funds" } });
    }
    return steps;
  };

  const received = (
    person: DemoPerson, chequeNo: string, bank: string, amount: number, chequeDate: IsoDate, steps: DemoSpec["steps"] = [], reference?: string,
  ) => specs.push({ direction: "received", person, chequeNo, bank, amount: rs(amount), chequeDate, givenOn: addDays(chequeDate, -38) > today ? day(-4) : addDays(chequeDate, -38), steps, reference });
  const issued = (person: DemoPerson, chequeNo: string, amount: number, chequeDate: IsoDate, reference?: string) => {
    const due = bankingDayFrom(chequeDate, calendar);
    specs.push({
      direction: "issued", person, chequeNo, bank: "Meezan Bank", amount: rs(amount), chequeDate, reference,
      givenOn: addDays(chequeDate, -45) > today ? day(-6) : addDays(chequeDate, -45),
      steps: due < today ? [{ step: { type: "clear", on: due }, by: "staff" }] : [],
    });
  };

  // Twelve monthly cheques from one customer, a third of the way through.
  const tenth = `${addMonths(today, -4).slice(0, 7)}-10`;
  for (const row of buildSeries({ chequeNo: "00417301", date: tenth }, 12)) {
    specs.push({
      direction: "received", person: "noor", chequeNo: row.chequeNo, bank: "Bank Alfalah", amount: rs(140_000), chequeDate: row.date,
      givenOn: addDays(tenth, -5), series: "noor", steps: row.date < today ? throughBank(row.date) : [], reference: "Yearly account",
    });
  }

  // Twelve rent cheques of our own.
  const fifth = `${addMonths(today, -5).slice(0, 7)}-05`;
  for (const row of buildSeries({ chequeNo: "10022841", date: fifth }, 12)) {
    const due = bankingDayFrom(row.date, calendar);
    specs.push({
      direction: "issued", person: "landlord", chequeNo: row.chequeNo, bank: "Meezan Bank", amount: rs(95_000), chequeDate: row.date,
      givenOn: addDays(fifth, -9), series: "rent", reference: "Shop rent",
      steps: due < today ? [{ step: { type: "clear", on: due }, by: "staff" }] : [],
    });
  }

  // Finished business, so that customers have a record.
  received("madina", "00090412", "MCB Bank", 215_000, open(-96), throughBank(open(-96)), "Bill 1184");
  received("madina", "00090415", "MCB Bank", 188_000, open(-61), throughBank(open(-61)), "Bill 1207");
  received("curtain", "70013355", "Habib Bank (HBL)", 260_000, open(-84), throughBank(open(-84)), "Bill 1190");
  received("curtain", "70013361", "Habib Bank (HBL)", 305_000, open(-49), throughBank(open(-49)), "Bill 1215");
  received("rafiq", "02218804", "Allied Bank", 72_000, open(-70), throughBank(open(-70)));
  received("rafiq", "02218809", "Allied Bank", 64_500, open(-35), throughBank(open(-35)));
  received("uniforms", "55101270", "Faysal Bank", 340_000, open(-110), throughBank(open(-110)), "Bill 1171");
  received("hamza", "31420077", "Bank Al Habib", 118_000, open(-76), throughBank(open(-76)));
  received("javed", "00638120", "United Bank (UBL)", 145_000, open(-104), throughBank(open(-104)));

  // One that was late: the customer asked us to wait.
  const held = open(-52);
  received("hamza", "31420083", "Bank Al Habib", 96_000, held, [
    { step: { type: "hold", until: addDays(held, 12) } },
    ...throughBank(addDays(held, 12)),
  ]);

  // One that bounced, went in again and cleared.
  const twice = open(-66);
  const bouncedTwice = addBankingDays(twice, 2, calendar);
  received("javed", "00638124", "United Bank (UBL)", 130_000, twice, [
    ...throughBank(twice, "bounce"),
    { step: { type: "present_again", on: addBankingDays(bouncedTwice, 4, calendar), by: "us", accountId: "main" } },
    { step: { type: "clear", on: addBankingDays(bouncedTwice, 6, calendar) } },
  ], "Bill 1201");

  // One we passed on that came back. The customer owes us and we owe the supplier.
  const passed = open(-13);
  received("javed", "00638131", "United Bank (UBL)", 85_000, passed, [
    { step: { type: "pass_on", on: addDays(passed, -16), to: "packaging" }, by: "owner" },
    { step: { type: "bounce", on: addBankingDays(passed, 3, calendar), reason: "Not enough funds" } },
  ], "Bill 1229");

  // At the bank, waiting for an answer.
  const waiting = open(-6);
  received("rafiq", "02218815", "Allied Bank", 78_000, waiting, [{ step: { type: "deposit", on: waiting, accountId: "main" } }], "Bill 1240");

  // For the next deposit slip.
  received("madina", "00090422", "MCB Bank", 295_000, day(1), [], "Bill 1244");
  received("curtain", "70013370", "Habib Bank (HBL)", 164_000, day(0), [], "Bill 1246");
  received("rafiq", "02218821", "Allied Bank", 58_500, day(-1));

  // Still ahead.
  received("javed", "00638137", "United Bank (UBL)", 240_000, open(8), [], "Bill 1251");
  received("hamza", "31420090", "Bank Al Habib", 175_000, open(11), [
    { step: { type: "pass_on", on: day(-2), to: "dyeing" }, by: "owner" },
  ], "Bill 1253");
  received("curtain", "70013374", "Habib Bank (HBL)", 385_000, open(16), [], "Bill 1258");
  received("uniforms", "55101288", "Faysal Bank", 410_000, open(37), [], "Bill 1262");
  received("madina", "00090427", "MCB Bank", 230_000, open(52), [], "Bill 1265");

  issued("packaging", "10022853", 62_000, open(-44), "Cartons");
  issued("thread", "10022854", 285_000, open(-31), "Invoice 8812");
  issued("dyeing", "10022856", 330_000, open(9), "Invoice 340");
  issued("packaging", "10022857", 118_000, open(15), "Cartons");
  issued("thread", "10022858", 850_000, open(24), "Invoice 8907");
  issued("dyeing", "10022859", 345_000, open(44), "Invoice 352");
  issued("thread", "10022860", 260_000, open(61), "Invoice 8951");

  return specs.map(play);
}

function play(spec: DemoSpec): DemoCheque {
  let state: ChequeState = {
    direction: spec.direction, status: spec.direction === "issued" ? "issued" : "in_hand", chequeDate: spec.chequeDate,
    holdUntil: null, holdCount: 0, accountId: spec.direction === "issued" ? "main" : null, depositedOn: null, clearedOn: null,
    bouncedOn: null, bounceCount: 0, bounceReason: null, passedToId: null, passedOn: null, supplierClaim: "none",
    supplierPaidOn: null, supplierPaidHow: null, settledOn: null, settledHow: null, closedOn: null,
  };
  let passedTo: DemoPerson | null = null;
  const log: DemoCheque["log"] = [];
  for (const { step, by = "staff" } of spec.steps ?? []) {
    const on = "on" in step ? step.on : spec.chequeDate;
    if (step.type === "pass_on") passedTo = step.to;
    const result = applyStep(state, step.type === "pass_on" ? { type: "pass_on", on: step.on, toId: step.to } : step, on);
    if (!result.ok) throw new Error(`Demo cheque ${spec.chequeNo}: ${result.error}`);
    log.push({ action: step.type, on, by, before: state, patch: result.patch });
    state = { ...state, ...result.patch };
  }
  return { ...spec, state, passedTo, log };
}
