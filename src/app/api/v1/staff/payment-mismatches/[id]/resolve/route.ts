import { getData } from "@/lib/data";
import { handle, json, readJson } from "@/lib/http";
import { enforce } from "@/lib/ratelimit";
import { mismatchResolve, parse, parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

/** Assistance : clôt un écart de montant (une seule fois, justification obligatoire). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    await enforce(`mismatch-resolve:user:${me.id}`, 60, 3600);
    const id = parseId((await params).id, "Écart");
    return json({ mismatch: await getData().resolvePaymentMismatch(me.id, id, parse(mismatchResolve, await readJson(req))) });
  });
}
