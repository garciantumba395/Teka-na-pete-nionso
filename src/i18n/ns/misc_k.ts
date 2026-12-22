import { defineNamespace } from "../define";

// Espace de noms « misc_k » : pages d'erreur, page introuvable, invitation à installer l'application. Clé complète « misc_k.<clé> ».
// ln et sw : bêta, à relire par des locuteurs natifs ; clés absentes = repli sur le français.
export default defineNamespace({
  name: "misc_k",
  client: true,
  fr: {
    error_unexpected: "Erreur inattendue.",
    not_found_title: "Page introuvable",
    not_found_body: "Le lien est peut-être ancien, ou l'annonce a été retirée.",
    back_home: "Retour à l'accueil",
    error_title: "Quelque chose s'est mal passé",
    error_body: "Ce n'est pas de ta faute. Vérifie ta connexion puis réessaie.",
    install_aria: "Installer l'application",
    install_title: "Installe l'appli sur ton téléphone",
    install_prompt_body: "Elle s'ouvre en un geste et charge plus vite, même quand le réseau est lent.",
    install_ios_body: "Touche le bouton Partager de ton navigateur, puis « Ajouter à l'écran d'accueil » : elle s'ouvrira comme une appli.",
    install_button: "Installer",
    install_close: "Fermer l'invitation à installer l'application",
  },
  en: {
    error_unexpected: "Unexpected error.",
    not_found_title: "Page not found",
    not_found_body: "The link may be old, or the listing has been removed.",
    back_home: "Back to home",
    error_title: "Something went wrong",
    error_body: "It's not your fault. Check your connection and try again.",
    install_aria: "Install the app",
    install_title: "Install the app on your phone",
    install_prompt_body: "It opens in one tap and loads faster, even on a slow network.",
    install_ios_body: "Tap your browser's Share button, then \"Add to Home Screen\": it will open like an app.",
    install_button: "Install",
    install_close: "Close the install prompt",
  },
  ln: {
    not_found_title: "Page emonani te",
    back_home: "Zonga na accueil",
  },
  sw: {
    error_unexpected: "Hitilafu isiyotarajiwa.",
    not_found_title: "Ukurasa haupatikani",
    not_found_body: "Kiungo huenda ni cha zamani, au tangazo limeondolewa.",
    back_home: "Rudi mwanzo",
    error_title: "Kuna tatizo limetokea",
    error_body: "Si kosa lako. Angalia mtandao wako kisha ujaribu tena.",
    install_button: "Sakinisha",
  },
});
