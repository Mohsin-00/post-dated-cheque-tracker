import { addDays, type IsoDate } from "./dates";
import type { Sheet } from "./read-file";

const slashes = (date: IsoDate) => date.split("-").reverse().join("/");

/** A list the way a shop might keep it, for people trying the demo. One line has a mistake and one is in the demo already. */
export function sampleSheet(today: IsoDate): Sheet {
  const on = (days: number) => slashes(addDays(today, days));
  return {
    name: "",
    rows: [
      ["Cheques to add"],
      [],
      ["Party Name", "Chq. No.", "Bank", "Due Date", "Amount (Rs.)", "Remarks"],
      ["Gulshan Boutique", "00761204", "Bank Alfalah", on(18), "1,20,000", "Winter stock"],
      ["Gulshan Boutique", "00761205", "Bank Alfalah", on(48), "1,20,000", "Winter stock"],
      ["Star Home Textiles", "41200977", "MCB Bank", on(25), "Rs. 86,500/-", ""],
      ["Javed & Sons", "00638137", "United Bank (UBL)", on(8), "2,40,000", ""],
      ["Anarkali Emporium", "00015533", "Askari Bank", on(33), "", "Ask for the amount"],
      ["Noor Cloth House", "00417350", "Bank Alfalah", on(40), "75,000", "Extra order"],
      ["Total", "", "", "", "6,41,500", ""],
    ],
  };
}
