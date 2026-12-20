import type { Translate } from "../types.ts"
import type { settings as fr } from "../fr/settings.ts"

export const settings: Translate<typeof fr> = {
  "settings.title": "Settings",
  "settings.display.title": "Display",
  "settings.display.hint": "The interface language is stored on this device only.",
  "settings.account.title": "Account",
  "settings.account.signedInAs": "Signed in as",
  "settings.account.signOut": "Sign out",
  "settings.users.title": "Household accounts",
  "settings.users.adminTag": "administrator",
  "settings.users.hint":
    "An account is created the first time each person signs in, and the first one is the administrator. Who can sign in is set in the identity provider: remove access there too for someone whose account you delete, or it is created again at their next sign-in.",
  "settings.users.makeAdmin": "Make administrator",
  "settings.users.makeMember": "Make member",
  "settings.users.delete": "Delete",
  "settings.users.deleteConfirm": "Delete {name}'s account? Their recipes are kept.",
  "settings.ai.title": "Artificial intelligence",
  "settings.ai.checking": "Checking…",
  "settings.ai.enabled": "AI features are enabled.",
  "settings.ai.disabled": "AI features are disabled.",
  "settings.ai.hint":
    "Step correction and rewording, automatic description, tag and season suggestions, import from text or a photo. The relevant content is sent to the AI provider chosen by the server.",
  "settings.ai.setup":
    "To enable AI, set the AI_API_KEY environment variable on the server (and AI_PROVIDER: gemini, openai or anthropic), then restart it.",
  "settings.ai.askAdmin": "Ask an administrator to enable AI on the server.",
  "settings.data.title": "Backup",
  "settings.data.hint":
    "The export contains all recipes (including photos, personal notes and reviews) in a JSON file. The import adds the file's recipes to the existing ones; each review is attached to the account with the same username, or to \"Former account\" if it doesn't exist.",
  "settings.data.export": "Export (JSON)",
  "settings.data.import": "Import (JSON)",
  "settings.data.importing": "Importing…",
  "settings.data.confirmTitle": "Import “{name}”?",
  "settings.data.confirmBody": "The file's recipes are added as new recipes: importing the same file twice duplicates them.",
  "settings.data.confirmImport": "Import",
  "settings.data.imported": {
    one: "{count} recipe imported.",
    other: "{count} recipes imported."
  },
  "settings.data.invalidFile": "This file is not a valid Popote export",
  "settings.data.format": "Backup format: {format}. The export writes this version and the import only accepts it.",
  "settings.data.unsupportedFormat": 'This file uses the format "{found}", but only "{expected}" can be imported.',
  "settings.data.noFormat": "unknown",
  "settings.usage.title": "Usage",
  "settings.usage.refresh": "Refresh",
  "settings.usage.lastDay": "Last 24 hours",
  "settings.usage.lastMonth": "Last 30 days",
  "settings.usage.total": "Since the beginning",
  "settings.usage.kTokens": "k tokens",
  "settings.usage.calls": {
    one: "{count} call",
    other: "{count} calls"
  },
  "settings.usage.detail": "{calls} · {input} k input · {output} k output",
  "settings.usage.callsColumn": "Calls",
  "settings.usage.none": "No AI calls in the last 30 days.",
  "settings.usage.byFeature": "By feature, last 30 days",
  "settings.usage.byUser": "By person, last 30 days",
  "settings.usage.formerAccount": "Former account",
  "settings.usage.chartLabel": "Thousands of tokens used per day over the last 30 days",
  "settings.usage.chartCaption": "Thousands of tokens per day (UTC)",
  "settings.usage.barTitle": "{date}: {tokens} k tokens, {calls}",
  "settings.usage.footnote":
    "Token counts returned by the AI provider on each call, with the model's reasoning included in the output. The cost depends on the model and on your provider plan.",
  "settings.usage.feature.improveStep": "Step correction or rewording",
  "settings.usage.feature.improveRecipe": "Recipe correction or rewording",
  "settings.usage.feature.describe": "Automatic description",
  "settings.usage.feature.suggest": "Tag and season suggestions",
  "settings.usage.feature.importRecipe": "Recipe import",
  "settings.usage.feature.matchFoods": "Ciqual foods"
}
