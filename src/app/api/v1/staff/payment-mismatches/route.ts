import { getData } from "@/lib/data";
import { handle, json } from "@/lib/http";
import { requireUser } from "@/lib/session";

/** Assistance : écarts de montant annoncés par le fournisseur de paiement, à traiter et récemment traités. */
export async function GET() {
  return handle(async () => {
    const me = await requireUser();
    return json(await getData().listPaymentMismatches(me.id));
  });
}
