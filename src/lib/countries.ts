import type { CurrencyCode, Grouping } from "./money";

/** Starting settings per country. Every one of them can be changed later in Settings. */
export interface Country {
  name: string;
  currency: CurrencyCode;
  grouping: Grouping;
  dialCode: string;
  timeZone: string;
  /** Days banks do not clear cheques. 0 is Sunday. */
  closedWeekdays: number[];
  /** Months after its date that a cheque can still be deposited. */
  validityMonths: number;
  /** Public holidays that fall on the same date every year. The ones that follow the moon are added by hand. */
  holidays: [day: string, name: string][];
  /** Suggestions while typing a bank name. Any other name is accepted too. */
  banks: string[];
}

export const COUNTRIES = {
  PK: {
    name: "Pakistan", currency: "PKR", grouping: "lakh", dialCode: "92", timeZone: "Asia/Karachi",
    closedWeekdays: [0, 6], validityMonths: 6,
    holidays: [
      ["02-05", "Kashmir Day"], ["03-23", "Pakistan Day"], ["05-01", "Labour Day"], ["08-14", "Independence Day"],
      ["11-09", "Iqbal Day"], ["12-25", "Quaid-e-Azam Day"],
    ],
    banks: [
      "Allied Bank", "Askari Bank", "Bank Al Habib", "Bank Alfalah", "BankIslami", "Bank of Punjab", "Dubai Islamic Bank",
      "Faysal Bank", "Habib Bank (HBL)", "Habib Metropolitan Bank", "JS Bank", "MCB Bank", "Meezan Bank",
      "National Bank of Pakistan", "Soneri Bank", "Standard Chartered", "United Bank (UBL)",
    ],
  },
  IN: {
    name: "India", currency: "INR", grouping: "lakh", dialCode: "91", timeZone: "Asia/Kolkata",
    closedWeekdays: [0], validityMonths: 3,
    holidays: [["01-26", "Republic Day"], ["08-15", "Independence Day"], ["10-02", "Gandhi Jayanti"], ["12-25", "Christmas Day"]],
    banks: [
      "Axis Bank", "Bank of Baroda", "Bank of India", "Canara Bank", "Federal Bank", "HDFC Bank", "ICICI Bank", "IDBI Bank",
      "IndusInd Bank", "Kotak Mahindra Bank", "Punjab National Bank", "State Bank of India", "Union Bank of India", "Yes Bank",
    ],
  },
  AE: {
    name: "United Arab Emirates", currency: "AED", grouping: "thousand", dialCode: "971", timeZone: "Asia/Dubai",
    closedWeekdays: [0, 6], validityMonths: 6,
    holidays: [["01-01", "New Year's Day"], ["12-02", "National Day"], ["12-03", "National Day"]],
    banks: [
      "Abu Dhabi Commercial Bank", "Abu Dhabi Islamic Bank", "Commercial Bank of Dubai", "Dubai Islamic Bank", "Emirates Islamic",
      "Emirates NBD", "First Abu Dhabi Bank", "Mashreq", "RAKBANK", "Sharjah Islamic Bank",
    ],
  },
  SA: {
    name: "Saudi Arabia", currency: "SAR", grouping: "thousand", dialCode: "966", timeZone: "Asia/Riyadh",
    closedWeekdays: [5, 6], validityMonths: 6,
    holidays: [["02-22", "Founding Day"], ["09-23", "National Day"]],
    banks: ["Al Rajhi Bank", "Alinma Bank", "Arab National Bank", "Bank AlJazira", "Banque Saudi Fransi", "Riyad Bank", "Saudi Awwal Bank", "Saudi National Bank"],
  },
  BD: {
    name: "Bangladesh", currency: "BDT", grouping: "lakh", dialCode: "880", timeZone: "Asia/Dhaka",
    closedWeekdays: [5, 6], validityMonths: 6,
    holidays: [
      ["02-21", "Language Martyrs' Day"], ["03-26", "Independence Day"], ["04-14", "Bengali New Year"], ["05-01", "May Day"],
      ["12-16", "Victory Day"], ["12-25", "Christmas Day"],
    ],
    banks: ["BRAC Bank", "City Bank", "Dutch-Bangla Bank", "Eastern Bank", "Islami Bank Bangladesh", "Janata Bank", "Pubali Bank", "Sonali Bank"],
  },
  LK: {
    name: "Sri Lanka", currency: "LKR", grouping: "thousand", dialCode: "94", timeZone: "Asia/Colombo",
    closedWeekdays: [0, 6], validityMonths: 6,
    holidays: [["02-04", "National Day"], ["04-14", "Sinhala and Tamil New Year"], ["05-01", "May Day"], ["12-25", "Christmas Day"]],
    banks: ["Bank of Ceylon", "Commercial Bank", "Hatton National Bank", "National Savings Bank", "People's Bank", "Sampath Bank", "Seylan Bank"],
  },
  OM: {
    name: "Oman", currency: "OMR", grouping: "thousand", dialCode: "968", timeZone: "Asia/Muscat",
    closedWeekdays: [5, 6], validityMonths: 6,
    holidays: [],
    banks: ["Bank Dhofar", "Bank Muscat", "Bank Nizwa", "National Bank of Oman", "Oman Arab Bank", "Sohar International"],
  },
  QA: {
    name: "Qatar", currency: "QAR", grouping: "thousand", dialCode: "974", timeZone: "Asia/Qatar",
    closedWeekdays: [5, 6], validityMonths: 6,
    holidays: [["12-18", "National Day"]],
    banks: ["Commercial Bank", "Doha Bank", "Dukhan Bank", "Masraf Al Rayan", "Qatar Islamic Bank", "QNB"],
  },
  KW: {
    name: "Kuwait", currency: "KWD", grouping: "thousand", dialCode: "965", timeZone: "Asia/Kuwait",
    closedWeekdays: [5, 6], validityMonths: 6,
    holidays: [["01-01", "New Year's Day"], ["02-25", "National Day"], ["02-26", "Liberation Day"]],
    banks: ["Al Ahli Bank of Kuwait", "Boubyan Bank", "Burgan Bank", "Gulf Bank", "Kuwait Finance House", "National Bank of Kuwait"],
  },
  BH: {
    name: "Bahrain", currency: "BHD", grouping: "thousand", dialCode: "973", timeZone: "Asia/Bahrain",
    closedWeekdays: [5, 6], validityMonths: 6,
    holidays: [["01-01", "New Year's Day"], ["05-01", "Labour Day"], ["12-16", "National Day"], ["12-17", "National Day"]],
    banks: ["Ahli United Bank", "Al Salam Bank", "Bank of Bahrain and Kuwait", "Bahrain Islamic Bank", "National Bank of Bahrain"],
  },
  PH: {
    name: "Philippines", currency: "PHP", grouping: "thousand", dialCode: "63", timeZone: "Asia/Manila",
    closedWeekdays: [0, 6], validityMonths: 6,
    holidays: [
      ["01-01", "New Year's Day"], ["04-09", "Day of Valor"], ["05-01", "Labor Day"], ["06-12", "Independence Day"],
      ["11-01", "All Saints' Day"], ["12-08", "Immaculate Conception"], ["12-25", "Christmas Day"], ["12-30", "Rizal Day"],
    ],
    banks: ["Bank of the Philippine Islands", "BDO Unibank", "China Banking Corporation", "Land Bank", "Metrobank", "PNB", "RCBC", "Security Bank", "UnionBank"],
  },
  MY: {
    name: "Malaysia", currency: "MYR", grouping: "thousand", dialCode: "60", timeZone: "Asia/Kuala_Lumpur",
    closedWeekdays: [0, 6], validityMonths: 6,
    holidays: [["05-01", "Labour Day"], ["08-31", "National Day"], ["09-16", "Malaysia Day"], ["12-25", "Christmas Day"]],
    banks: ["AmBank", "Bank Islam", "CIMB Bank", "Hong Leong Bank", "Maybank", "Public Bank", "RHB Bank"],
  },
  KE: {
    name: "Kenya", currency: "KES", grouping: "thousand", dialCode: "254", timeZone: "Africa/Nairobi",
    closedWeekdays: [0, 6], validityMonths: 6,
    holidays: [
      ["01-01", "New Year's Day"], ["05-01", "Labour Day"], ["06-01", "Madaraka Day"], ["10-10", "Mazingira Day"],
      ["10-20", "Mashujaa Day"], ["12-12", "Jamhuri Day"], ["12-25", "Christmas Day"], ["12-26", "Boxing Day"],
    ],
    banks: ["Absa Bank Kenya", "Co-operative Bank", "Diamond Trust Bank", "Equity Bank", "I&M Bank", "KCB Bank", "NCBA Bank", "Stanbic Bank"],
  },
  NG: {
    name: "Nigeria", currency: "NGN", grouping: "thousand", dialCode: "234", timeZone: "Africa/Lagos",
    closedWeekdays: [0, 6], validityMonths: 6,
    holidays: [
      ["01-01", "New Year's Day"], ["05-01", "Workers' Day"], ["06-12", "Democracy Day"], ["10-01", "Independence Day"],
      ["12-25", "Christmas Day"], ["12-26", "Boxing Day"],
    ],
    banks: ["Access Bank", "Fidelity Bank", "First Bank", "Guaranty Trust Bank", "Stanbic IBTC", "Union Bank", "United Bank for Africa", "Zenith Bank"],
  },
  GB: {
    name: "United Kingdom", currency: "GBP", grouping: "thousand", dialCode: "44", timeZone: "Europe/London",
    closedWeekdays: [0, 6], validityMonths: 6,
    holidays: [["01-01", "New Year's Day"], ["12-25", "Christmas Day"], ["12-26", "Boxing Day"]],
    banks: ["Barclays", "HSBC", "Lloyds Bank", "NatWest", "Royal Bank of Scotland", "Santander"],
  },
} satisfies Record<string, Country>;

export type CountryCode = keyof typeof COUNTRIES;

export const COUNTRY_CODES = Object.keys(COUNTRIES) as [CountryCode, ...CountryCode[]];
