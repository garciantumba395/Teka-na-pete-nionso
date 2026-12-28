import { getData } from "@/lib/data";
import { handle, json, readJson } from "@/lib/http";
import { enforce } from "@/lib/ratelimit";
import { refundReview, parse, parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

/** Assistance : confirme ou refuse un remboursement manuel proposé par une autre personne. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    await enforce(`refund-settle:user:${me.id}`, 60, 3600);
    const id = parseId((await params).id, "Remboursement");
    return json({ refund: await getData().reviewRefund(me.id, id, parse(refundReview, await readJson(req))) });
  });
}
