import { getData } from "@/lib/data";
import { handle, json } from "@/lib/http";
import { requireUser } from "@/lib/session";

/** Assistance : remboursements non exécutés par le fournisseur, et ceux réglés récemment après un incident. */
export async function GET() {
  return handle(async () => {
    const me = await requireUser();
    return json(await getData().listRefundIssues(me.id));
  });
}
