import { getData } from "@/lib/data";
import { handle, json, readJson } from "@/lib/http";
import { hiddenItemDecision, parse, parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

/** Assistance : remet en ligne ou retire une annonce corrigée (rôle contrôlé par la couche de données, agent V). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    const id = parseId((await params).id, "Annonce");
    const { decision } = parse(hiddenItemDecision, await readJson(req));
    await getData().reviewHiddenItem(me.id, id, decision);
    return json({ ok: true });
  });
}
