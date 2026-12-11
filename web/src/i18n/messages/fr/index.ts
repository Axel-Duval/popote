import { auth } from "./auth.ts"
import { common } from "./common.ts"
import { cook } from "./cook.ts"
import { errors } from "./errors.ts"
import { form } from "./form.ts"
import { list } from "./list.ts"
import { recipe } from "./recipe.ts"
import { settings } from "./settings.ts"

// French is the reference for the keys. The keys of each domain live in their own file.
export const fr = { ...common, ...auth, ...list, ...recipe, ...form, ...cook, ...settings, ...errors }
export type MessageKey = keyof typeof fr
