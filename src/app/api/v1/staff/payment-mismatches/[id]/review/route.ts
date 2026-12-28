import { getData } from "@/lib/data";
import { handle, json, readJson } from "@/lib/http";
import { enforce } from "@/lib/ratelimit";
import { mismatchReview, parse, parseId } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

/** Assistance : confirme ou refuse la décision proposée par une autre personne. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    await enforce(`mismatch-resolve:user:${me.id}`, 60, 3600);
    const id = parseId((await params).id, "Écart");
    return json({ mismatch: await getData().reviewPaymentMismatch(me.id, id, parse(mismatchReview, await readJson(req))) });
  });
}
