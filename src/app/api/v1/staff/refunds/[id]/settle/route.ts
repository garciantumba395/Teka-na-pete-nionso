import { getData } from "@/lib/data";
import { handle, json, readJson } from "@/lib/http";
import { enforce } from "@/lib/ratelimit";
import { parse, parseId, refundSettle } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

/** Assistance : note un remboursement fait à la main chez le fournisseur (justification obligatoire). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    await enforce(`refund-settle:user:${me.id}`, 60, 3600);
    const id = parseId((await params).id, "Remboursement");
    return json({ refund: await getData().settleRefundManually(me.id, id, parse(refundSettle, await readJson(req)).note) });
  });
}
