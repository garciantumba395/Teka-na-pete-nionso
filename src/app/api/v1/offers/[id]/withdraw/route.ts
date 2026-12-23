import { getData } from "@/lib/data";
import { handle, json } from "@/lib/http";
import { enforce } from "@/lib/ratelimit";
import { parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

// ---- agent U : réponse à une offre de prix (voir DataLayer.withdrawOffer)
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    const id = parseId((await params).id, "Offre");
    await enforce(`offer-answer:user:${me.id}`, 40, 600);
    return json({ offer: await getData().withdrawOffer(id, me.id) });
  });
}
