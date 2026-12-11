import type { Translate } from "../types.ts"
import type { fr } from "../fr/index.ts"
import { auth } from "./auth.ts"
import { common } from "./common.ts"
import { cook } from "./cook.ts"
import { errors } from "./errors.ts"
import { form } from "./form.ts"
import { list } from "./list.ts"
import { recipe } from "./recipe.ts"
import { settings } from "./settings.ts"

export const en: Translate<typeof fr> = { ...common, ...auth, ...list, ...recipe, ...form, ...cook, ...settings, ...errors }
