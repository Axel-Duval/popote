import type { Msg } from "../types.ts"

export const settings = {
  "settings.title": "Réglages",
  "settings.display.title": "Affichage",
  "settings.display.hint": "La langue de l'interface est mémorisée sur cet appareil uniquement.",
  "settings.account.title": "Compte",
  "settings.account.signedInAs": "Connecté en tant que",
  "settings.account.signOut": "Se déconnecter",
  "settings.users.title": "Comptes du foyer",
  "settings.users.adminTag": "administrateur",
  "settings.users.hint":
    "Un compte est créé à la première connexion de chaque personne, et le premier est administrateur. Qui peut se connecter se règle dans le fournisseur d'identité : retirez-y aussi l'accès d'une personne dont vous supprimez le compte, sinon il sera recréé à sa prochaine connexion.",
  "settings.users.makeAdmin": "Nommer administrateur",
  "settings.users.makeMember": "Repasser membre",
  "settings.users.delete": "Supprimer",
  "settings.users.deleteConfirm": "Supprimer le compte de {name} ? Ses recettes sont conservées.",
  "settings.ai.title": "Intelligence artificielle",
  "settings.ai.checking": "Vérification…",
  "settings.ai.enabled": "Les fonctions IA sont activées.",
  "settings.ai.disabled": "Les fonctions IA sont désactivées.",
  "settings.ai.hint":
    "Correction et reformulation des étapes, description automatique, suggestion de tags et de saisons, import depuis un texte ou une photo. Le contenu concerné est envoyé au fournisseur d'IA choisi par le serveur.",
  "settings.ai.setup":
    "Pour activer l'IA, définissez la variable d'environnement AI_API_KEY sur le serveur (et AI_PROVIDER : gemini, openai ou anthropic), puis redémarrez-le.",
  "settings.ai.askAdmin": "Demandez à un administrateur d'activer l'IA sur le serveur.",
  "settings.data.title": "Sauvegarde",
  "settings.data.hint":
    "L'export contient toutes les recettes (photos, notes personnelles et avis compris) dans un fichier JSON. L'import ajoute les recettes du fichier à celles existantes ; chaque avis est rattaché au compte du même nom d'utilisateur, ou à « Ancien compte » s'il n'existe pas.",
  "settings.data.export": "Exporter (JSON)",
  "settings.data.import": "Importer (JSON)",
  "settings.data.importing": "Import en cours…",
  "settings.data.confirmTitle": "Importer « {name} » ?",
  "settings.data.confirmBody":
    "Les recettes du fichier sont ajoutées comme nouvelles recettes : importer deux fois le même fichier les duplique.",
  "settings.data.confirmImport": "Importer",
  "settings.data.imported": {
    one: "{count} recette importée.",
    other: "{count} recettes importées."
  },
  "settings.data.invalidFile": "Ce fichier n'est pas un export Popote valide",
  "settings.data.format": "Format de sauvegarde : {format}. L'export écrit cette version et l'import n'accepte qu'elle.",
  "settings.data.unsupportedFormat": "Ce fichier est au format « {found} », mais seul « {expected} » peut être importé.",
  "settings.data.noFormat": "inconnu",
  "settings.usage.title": "Consommation",
  "settings.usage.refresh": "Actualiser",
  "settings.usage.lastDay": "24 dernières heures",
  "settings.usage.lastMonth": "30 derniers jours",
  "settings.usage.total": "Depuis le début",
  "settings.usage.kTokens": "k tokens",
  "settings.usage.calls": {
    one: "{count} appel",
    other: "{count} appels"
  },
  "settings.usage.detail": "{calls} · {input} k en entrée · {output} k en sortie",
  "settings.usage.callsColumn": "Appels",
  "settings.usage.none": "Aucun appel à l'IA ces 30 derniers jours.",
  "settings.usage.byFeature": "Par fonction, 30 derniers jours",
  "settings.usage.byUser": "Par personne, 30 derniers jours",
  "settings.usage.formerAccount": "Ancien compte",
  "settings.usage.chartLabel": "Milliers de tokens consommés par jour sur les 30 derniers jours",
  "settings.usage.chartCaption": "Milliers de tokens par jour (UTC)",
  "settings.usage.barTitle": "{date} : {tokens} k tokens, {calls}",
  "settings.usage.footnote":
    "Nombres de tokens renvoyés par le fournisseur d'IA à chaque appel, réflexion du modèle comprise dans la sortie. Le coût dépend du modèle et de votre offre.",
  "settings.usage.feature.improveStep": "Correction ou reformulation d'une étape",
  "settings.usage.feature.improveRecipe": "Correction ou reformulation de la recette",
  "settings.usage.feature.describe": "Description automatique",
  "settings.usage.feature.suggest": "Suggestion de tags et saisons",
  "settings.usage.feature.importRecipe": "Import de recette",
  "settings.usage.feature.matchFoods": "Aliments Ciqual"
} satisfies Record<string, Msg>
