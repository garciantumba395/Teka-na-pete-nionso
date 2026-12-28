import { getData } from "@/lib/data";
import { handle, json, readJson } from "@/lib/http";
import { enforce } from "@/lib/ratelimit";
import { offerCreate, parse, parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

// ---- agent U : proposer un prix (voir DataLayer.proposeOffer)
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    const id = parseId((await params).id, "Conversation");
    // 20 offres par heure au total, 6 par heure sur la même annonce : assez pour négocier, pas pour harceler un vendeur.
    await enforce(`offer:user:${me.id}`, 20, 3600);
    await enforce(`offer:conv:${me.id}:${id}`, 6, 3600);
    const input = parse(offerCreate, await readJson(req));
    return json({ message: await getData().proposeOffer(id, me.id, input) }, 201);
  });
}
