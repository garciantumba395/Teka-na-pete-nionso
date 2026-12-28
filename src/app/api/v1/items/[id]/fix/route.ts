import { getData } from "@/lib/data";
import { handle, json, readJson } from "@/lib/http";
import { enforce } from "@/lib/ratelimit";
import { itemCreate, parse, parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

/** Vendeur : corrige son annonce masquée et la renvoie en vérification (agent V). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    const id = parseId((await params).id, "Annonce");
    await enforce(`items:user:${me.id}`, 30, 3600); // même quota que la création : les photos pèsent autant
    const input = parse(itemCreate, await readJson(req));
    await getData().resubmitHiddenItem(me.id, id, { ...input, sizeLabel: input.sizeLabel || null, brand: input.brand || null, areaId: input.areaId ?? null });
    return json({ ok: true });
  });
}
