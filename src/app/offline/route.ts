import { APP_NAME } from "@/lib/copy";
import tokens from "@/styles/tokens.json";

// Page affichée par le service worker quand le réseau est coupé. C'est un document AUTONOME (styles et script en ligne,
// couleurs lues dans les jetons) : il ne dépend d'aucun fichier hashé de Next, donc il reste valable d'un déploiement à l'autre
// et s'affiche même si rien d'autre n'est en cache. Aucune donnée de membre n'y figure : il peut être mis en cache sans risque.
export const dynamic = "force-static";

const c = tokens.color;

// Les quatre langues (fr, en, ln, sw) sont EMPILÉES dans le document : la page est mise en cache par le service worker,
// elle ne peut donc pas dépendre d'un cookie de langue. Le français vient en premier ; ln et sw sont en bêta (relecture native à faire).
const TEXTS = [
  {
    lang: "fr",
    title: "Pas de connexion",
    body: "Tu es hors ligne pour le moment. Vérifie ton réseau ou ton forfait, puis réessaie. Tes annonces et tes commandes ne sont pas perdues : elles sont enregistrées sur nos serveurs.",
    retry: "Réessayer",
    still: "Toujours hors ligne.",
    trying: "Nouvelle tentative…",
  },
  {
    lang: "en",
    title: "No connection",
    body: "You're offline for now. Check your network or your data plan, then try again. Your listings and orders aren't lost: they're saved on our servers.",
    retry: "Try again",
    still: "Still offline.",
    trying: "Trying again…",
  },
  {
    lang: "ln",
    title: "Réseau ezali te",
    body: "Ozali na réseau te mpo na ntango oyo. Tala réseau na yo to forfait na yo, sima meka lisusu. Annonces na yo mpe commandes na yo ebungi te: ebombami na serveurs na biso.",
    retry: "Meka lisusu",
    still: "Ozali naino na réseau te.",
    trying: "Ezali komeka lisusu…",
  },
  {
    lang: "sw",
    title: "Hakuna muunganisho",
    body: "Kwa sasa uko nje ya mtandao. Angalia mtandao au kifurushi chako, kisha ujaribu tena. Matangazo na maagizo yako hayajapotea: yamehifadhiwa kwenye seva zetu.",
    retry: "Jaribu tena",
    still: "Bado uko nje ya mtandao.",
    trying: "Inajaribu tena…",
  },
] as const;

const sections = TEXTS.map(
  (x, i) => `  <section lang="${x.lang}">
    <${i === 0 ? "h1" : "h2"}>${x.title}</${i === 0 ? "h1" : "h2"}>
    <p>${x.body}</p>
  </section>`,
).join("\n");
// Un seul bouton, étiqueté dans les quatre langues (le français d'abord).
const retryLabel = TEXTS.map((x) => `<span lang="${x.lang}">${x.retry}</span>`).join(' <span aria-hidden="true">·</span> ');
const messages = JSON.stringify({ still: TEXTS.map((x) => x.still).join(" · "), trying: TEXTS.map((x) => x.trying).join(" · ") });
const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="${c.bg}">
<meta name="robots" content="noindex">
<title>Pas de connexion · ${APP_NAME}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:${c.bg};color:${c.text};font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  main{max-width:28rem;text-align:center}
  .art{width:72px;height:72px;margin:0 auto 16px;border-radius:50%;background:${c["accent-subtle"]};color:${c["accent-strong"]};display:grid;place-items:center}
  h1,h2{margin:0 0 8px;font-size:1.375rem;line-height:1.3}
  section{padding:0 0 8px}
  section + section{border-top:1px solid ${c.border};padding-top:16px}
  p{margin:0 0 16px;color:${c["text-muted"]}}
  button{min-height:48px;padding:0 24px;border:0;border-radius:999px;background:${c.accent};color:${c["on-accent"]};font:inherit;font-weight:600;cursor:pointer}
  button:focus-visible{outline:3px solid ${c["accent-strong"]};outline-offset:3px}
  [role=status]{min-height:1.5em;margin-top:16px;font-size:.875rem}
</style>
</head>
<body>
<main>
  <div class="art" aria-hidden="true">
    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8.8a15 15 0 0 1 20 0M5 12.4a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><path d="M12 20h.01"/><path d="M3 3l18 18"/></svg>
  </div>
${sections}
  <button type="button" id="retry">${retryLabel}</button>
  <div role="status" id="state"></div>
</main>
<script>
  (function () {
    document.documentElement.setAttribute("data-hydrated", "1"); // même repère que le reste du site (tests de bout en bout)
    var state = document.getElementById("state");
    var msg = ${messages};
    document.getElementById("retry").addEventListener("click", function () {
      if (navigator.onLine === false) { state.textContent = msg.still; return; }
      state.textContent = msg.trying;
      location.reload();
    });
    window.addEventListener("online", function () { location.reload(); });
  })();
</script>
</body>
</html>
`;

export function GET() {
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Toujours revalidée : le service worker en garde sa propre copie, mais le navigateur ne la fige pas.
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
}
