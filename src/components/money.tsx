"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { BankCalendar } from "@/lib/calendar";
import type { IsoDate } from "@/lib/dates";
import { CURRENCIES, formatMoney, formatNumber, type MoneyStyle } from "@/lib/money";

export interface RegisterInfo {
  businessName: string;
  money: MoneyStyle;
  today: IsoDate;
  dialCode: string;
  closedWeekdays: number[];
  holidays: IsoDate[];
}

const RegisterContext = createContext<RegisterInfo | null>(null);

/** What every screen needs to know about the business: how it writes money and when its banks are open. */
export function RegisterProvider({ info, children }: { info: RegisterInfo; children: ReactNode }) {
  return <RegisterContext value={info}>{children}</RegisterContext>;
}

export function useRegister() {
  const info = useContext(RegisterContext);
  if (!info) throw new Error("useRegister needs a RegisterProvider above it");
  return useMemo(() => {
    const calendar: BankCalendar = { closedWeekdays: info.closedWeekdays, holidays: new Set(info.holidays) };
    return {
      ...info,
      calendar,
      symbol: CURRENCIES[info.money.currency].symbol,
      /** Rs 2,50,000 */
      money: (minor: number) => formatMoney(minor, info.money),
      /** 2,50,000 */
      number: (minor: number) => formatNumber(minor, info.money),
      style: info.money,
    };
  }, [info]);
}
