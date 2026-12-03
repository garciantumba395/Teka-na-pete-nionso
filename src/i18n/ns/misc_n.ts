import { defineNamespace } from "../define";

// Espace de noms « misc_n » : textes partagés de la zone N (photos jointes, erreurs communes). Clé complète « misc_n.<clé> ».
export default defineNamespace({
  name: "misc_n",
  client: true,
  fr: {
    error_unexpected: "Erreur inattendue.",
    you: "Toi",
    photo_attach: "Joindre une photo",
    photo_choose: "Choisir une photo",
    photo_preview_alt: "Aperçu de la photo à envoyer",
    photo_remove: "Retirer la photo",
    photo_preparing: "Préparation de la photo…",
    photo_preparing_sr: "Photo en cours de préparation",
    photo_unreadable: "Cette photo n'a pas pu être lue. Essaie avec une image JPEG ou PNG.",
    photo_enlarge: "Agrandir : {alt}",
  },
  en: {
    error_unexpected: "Unexpected error.",
    you: "You",
    photo_attach: "Attach a photo",
    photo_choose: "Choose a photo",
    photo_preview_alt: "Preview of the photo to send",
    photo_remove: "Remove photo",
    photo_preparing: "Preparing the photo…",
    photo_preparing_sr: "Photo is being prepared",
    photo_unreadable: "This photo couldn't be read. Try a JPEG or PNG image.",
    photo_enlarge: "Enlarge: {alt}",
  },
  ln: {
    you: "Yo",
    photo_choose: "Pona foto",
  },
  sw: {
    error_unexpected: "Hitilafu isiyotarajiwa.",
    you: "Wewe",
    photo_attach: "Ambatisha picha",
    photo_choose: "Chagua picha",
    photo_preview_alt: "Hakiki ya picha ya kutuma",
    photo_remove: "Ondoa picha",
    photo_preparing: "Inaandaa picha…",
    photo_preparing_sr: "Picha inaandaliwa",
    photo_unreadable: "Picha hii haikuweza kusomwa. Jaribu picha ya JPEG au PNG.",
    photo_enlarge: "Kuza: {alt}",
  },
});
