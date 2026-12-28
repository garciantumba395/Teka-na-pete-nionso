import { getData } from "@/lib/data";
import { handle, json } from "@/lib/http";
import { enforce } from "@/lib/ratelimit";
import { parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

/** Assistance : renvoie un remboursement au fournisseur. 200 même si le fournisseur refuse encore : voir `refund.status`. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    await enforce(`refund-retry:user:${me.id}`, 60, 3600);
    return json({ refund: await getData().retryRefund(me.id, parseId((await params).id, "Remboursement")) });
  });
}
