import { useCallback, useState } from "react"
import { useI18n } from "../i18n/index.tsx"
import { ConfirmDialog } from "./ConfirmDialog.tsx"

interface Question {
  readonly title: string
  readonly confirmLabel: string
  readonly resolve: (answer: boolean) => void
}

// A destructive confirmation that reads like window.confirm: `if (!(await ask({ title, confirmLabel }))) return`.
// Render `dialog` anywhere in the component; it is null while nothing is asked.
export const useConfirm = () => {
  const { t } = useI18n()
  const [question, setQuestion] = useState<Question | null>(null)

  const ask = useCallback(
    (options: { readonly title: string; readonly confirmLabel: string }) =>
      new Promise<boolean>((resolve) => setQuestion({ ...options, resolve })),
    []
  )

  const answer = (value: boolean) => {
    question?.resolve(value)
    setQuestion(null)
  }

  const dialog =
    question === null ? null : (
      <ConfirmDialog
        title={question.title}
        confirmLabel={question.confirmLabel}
        cancelLabel={t("common.cancel")}
        danger
        onConfirm={() => answer(true)}
        onCancel={() => answer(false)}
      />
    )

  return { ask, dialog }
}
