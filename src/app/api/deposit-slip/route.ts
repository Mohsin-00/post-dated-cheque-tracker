import { isIsoDate } from "@/lib/dates";
import { listAccounts } from "@/server/accounts";
import { readToday, readyToDeposit } from "@/server/cheques";
import { UserError } from "@/server/errors";
import { depositSlipPdf } from "@/server/export";
import { download, forMember } from "@/server/route";

export async function GET(request: Request) {
  return forMember(request, async (member) => {
    const { searchParams } = new URL(request.url);
    const wanted = searchParams.get("day");
    const day = isIsoDate(wanted) && wanted >= member.today ? wanted : (await readToday(member)).depositDay;
    const left = new Set(searchParams.get("leave")?.split(","));
    const [ready, accounts] = await Promise.all([readyToDeposit(member, day), listAccounts(member)]);
    const rows = ready.filter((cheque) => !left.has(cheque.id));
    if (rows.length === 0) throw new UserError("No cheques are ready for that day.");
    const account = accounts.find((item) => item.id === searchParams.get("account")) ?? accounts[0]!;
    return download(await depositSlipPdf(member, rows, day, account));
  });
}
