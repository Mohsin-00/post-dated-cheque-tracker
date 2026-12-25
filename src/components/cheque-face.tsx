import { formatDate, type IsoDate } from "@/lib/dates";
import { amountInWords, formatMoney, type MoneyStyle } from "@/lib/money";
import { Micr } from "./micr";

export interface ChequeFaceProps {
  bank: string;
  date: IsoDate;
  payTo: string;
  from: string;
  amount: number;
  chequeNo: string;
  money: MoneyStyle;
  stamp?: { text: string; tone: "red" | "ink" } | null;
}

/** A cheque as it looks on paper. The account number is blacked out here too: we never have it. */
export function ChequeFace({ bank, date, payTo, from, amount, chequeNo, money, stamp }: ChequeFaceProps) {
  const [year = "", month = "", day = ""] = date.split("-");
  return (
    <div className={`cheque ${stamp ? "stamped" : ""}`}>
      <div className="cheque-body shown">
        <div className="at-bank bank-name">{bank}</div>
        <div className="at-date">
          <span className="visually-hidden">{formatDate(date)}</span>
          <div className="date-boxes" aria-hidden="true">
            {[...day, ...month, ...year].map((digit, index) => <b key={index}>{digit}</b>)}
          </div>
        </div>
        <div className="at-pay line">
          <span className="printed">Pay</span>
          <span className="written">{payTo}</span>
        </div>
        <div className="at-words line">
          <span className="written">{amountInWords(amount, money)}</span>
        </div>
        <div className="at-amount amount-box">{formatMoney(amount, money)}</div>
        <div className="at-from">
          <span className="printed">From</span>
          <div className="written">{from}</div>
        </div>
        <div className="at-sign signature">Signature</div>
      </div>
      <div className="cheque-strip" aria-hidden="true">
        <Micr text={`"${chequeNo}"`} />
        <span className="micr-hidden" />
      </div>
      {stamp && <span className={`stamp ${stamp.tone === "ink" ? "ink" : ""}`}>{stamp.text}</span>}
    </div>
  );
}
