import { getData } from "@/lib/data";
import { handle, json } from "@/lib/http";
import { parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

/** Administration : débloque un membre (rôle admin contrôlé par la couche de données, agent V). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    const id = parseId((await params).id, "Membre");
    await getData().unbanUser(me.id, id);
    return json({ ok: true });
  });
}
