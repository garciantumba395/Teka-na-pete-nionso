import { createFakeData } from "../data/fake";
import { ConsoleSmsProvider } from "../sms/provider";
import { defineContract } from "./contract";

process.env.SMS_CONSOLE_QUIET = "1";

defineContract("couche factice", async () => {
  let t = 1_700_000_000_000;
  let step = 0;
  const sms = new ConsoleSmsProvider();
  const data = createFakeData({ now: () => (t += step), autoComplete: false, sms });
  return {
    data,
    now: () => t,
    advance: (ms) => { t += ms; },
    tick: (ms) => { step = ms; },
    ledger: async () => data.__ledger(),
    pendingEvents: async () => data.__pendingEvents(),
    flush: () => data.__flush(),
    provider: data.__provider,
    refunds: () => data.__provider.refunds.length,
    sentSms: () => sms.sent,
    settleSms: () => data.__settleSms(),
    setItemPrice: async (id, priceMinor, currency) => data.__setItemPrice(id, priceMinor, currency),
  };
});
