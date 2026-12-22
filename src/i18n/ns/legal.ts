import { defineNamespace } from "../define";

// Espace de noms « legal » : pages juridiques et liste des articles interdits (rendues côté serveur seulement). Clé complète « legal.<clé> ».
// ln et sw : bêta, à relire par des locuteurs natifs ; clés absentes = repli sur le français.
export default defineNamespace({
  name: "legal",
  client: false,
  fr: {
    terms_title: "Conditions et confidentialité",
    soon_title: "Bientôt disponible",
    back_home: "Retour à l'accueil",
    stub_body: "Cet écran ({id}) est prévu au jalon {milestone}.",
    terms_note: "Un avis juridique local est nécessaire avant le lancement public.",
    prohibited_title: "Ce qu'on ne peut pas vendre",
    prohibited_description: "La liste des articles interdits à la vente sur la plateforme.",
    prohibited_intro: "Pour protéger les acheteurs comme les vendeurs, certains articles ne peuvent pas être publiés. Une annonce qui en mentionne un dans son titre, sa description ou sa marque est refusée et reste en brouillon : rien n'est mis en ligne.",
    prohibited_list_aria: "Articles interdits",
    prohibited_hint: "Un doute sur un article ? Mieux vaut ne pas le publier. Tu peux aussi signaler une annonce qui ne respecte pas ces règles depuis sa fiche. Cette liste évolue : elle n'est pas exhaustive.",
    prohibited_back: "Retour au formulaire de vente",
  },
  en: {
    terms_title: "Terms and privacy",
    soon_title: "Coming soon",
    back_home: "Back to home",
    stub_body: "This screen ({id}) is planned for milestone {milestone}.",
    terms_note: "Local legal advice is needed before the public launch.",
    prohibited_title: "What you can't sell",
    prohibited_description: "The list of items that are banned from sale on the platform.",
    prohibited_intro: "To protect buyers and sellers alike, some items can't be published. A listing that mentions one in its title, description or brand is refused and stays a draft: nothing goes online.",
    prohibited_list_aria: "Banned items",
    prohibited_hint: "Not sure about an item? It's best not to publish it. You can also report a listing that breaks these rules from its page. This list changes over time: it isn't exhaustive.",
    prohibited_back: "Back to the sell form",
  },
  ln: {
    back_home: "Zonga na accueil",
    prohibited_title: "Biloko oyo ekoki kotekama te",
    prohibited_list_aria: "Biloko epekisami",
  },
  sw: {
    terms_title: "Masharti na faragha",
    soon_title: "Inakuja hivi karibuni",
    back_home: "Rudi mwanzo",
    terms_note: "Ushauri wa mwanasheria wa hapa nchini unahitajika kabla ya uzinduzi kwa umma.",
    prohibited_title: "Vitu ambavyo haviwezi kuuzwa",
    prohibited_description: "Orodha ya bidhaa zilizopigwa marufuku kuuzwa kwenye jukwaa.",
    prohibited_intro: "Ili kuwalinda wanunuzi na wauzaji, baadhi ya bidhaa haziwezi kuchapishwa. Tangazo linalotaja mojawapo kwenye kichwa, maelezo au chapa hukataliwa na kubaki rasimu: hakuna kinachochapishwa.",
    prohibited_list_aria: "Bidhaa zilizopigwa marufuku",
    prohibited_hint: "Una shaka kuhusu bidhaa fulani? Ni bora usiichapishe. Unaweza pia kuripoti tangazo lisilofuata kanuni hizi kutoka kwenye ukurasa wake. Orodha hii hubadilika: haijataja kila kitu.",
    prohibited_back: "Rudi kwenye fomu ya kuuza",
  },
});
