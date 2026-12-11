// Writing conventions applied to AI output, whatever the model returned.

const TRAILING_PUNCTUATION = /[\s.,;:!?…]+$/u
const SENTENCE_END = /[.!?…]\s?["»”)]?$/u

export const clip = (value: string, max: number): string => value.trim().slice(0, max)

// Ingredient names and notes: lowercase, no final punctuation. The "fr" locale is deliberate: recipe content is French.
export const ingredientText = (value: string): string => value.trim().replace(TRAILING_PUNCTUATION, "").toLocaleLowerCase("fr")

// Steps always end with a punctuation mark.
export const sentence = (value: string): string => {
  const text = value.trim()
  if (text === "" || SENTENCE_END.test(text)) return text
  return `${text.replace(/[\s,;:]+$/u, "")}.`
}
