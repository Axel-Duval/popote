import type { Role, User } from "@shared/users.ts"
import { BACKUP_FORMAT } from "@shared/backupFormat.ts"
import { Icon } from "../components/Icon.tsx"
import { useCallback, useEffect, useId, useRef, useState } from "react"
import type { FormEvent } from "react"
import { AiUsagePanel } from "../components/AiUsagePanel.tsx"
import { ConfirmDialog } from "../components/ConfirmDialog.tsx"
import { useConfirm } from "../components/useConfirm.tsx"
import { LanguagePicker } from "../components/LanguagePicker.tsx"
import { useI18n } from "../i18n/index.tsx"
import { api } from "../lib/api.ts"
import { createUser, deleteUser, exportBackup, importBackup } from "../lib/householdAdmin.ts"
import type { UserChange } from "../lib/householdAdmin.ts"
import { attempt } from "../lib/outcome.ts"
import { useRecipes, useSession, useUser } from "../lib/state.tsx"
import { downloadFile, errorMessage, useOnline } from "../lib/util.ts"
import {
  Actions,
  Button,
  Dialog,
  DialogHead,
  ErrorText,
  Field,
  FieldRow,
  H1,
  H2,
  H3,
  Hint,
  Input,
  ItemList,
  Notice,
  Panel,
  RowActions,
  Select,
  useModalDialog
} from "../ui/index.ts"

function Feedback({ error, notice }: { readonly error: string | null; readonly notice: string | null }) {
  return (
    <>
      {error !== null && <ErrorText role="alert">{error}</ErrorText>}
      {notice !== null && <Notice role="status">{notice}</Notice>}
    </>
  )
}

function PasswordSection() {
  const { t } = useI18n()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setNotice(null)
    const result = await attempt(() => api.session.changePassword({ payload: { currentPassword: current, newPassword: next } }))
    if (!result.ok) return setError(result.error)
    setCurrent("")
    setNext("")
    setNotice(t("settings.password.changed"))
  }

  return (
    <Panel as="form" className="mt-4" onSubmit={submit}>
      <H2>{t("settings.password.title")}</H2>
      <Field className="max-w-sm">
        {t("settings.password.current")}
        <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </Field>
      <Field className="max-w-sm">
        {t("settings.password.new")}
        <Input type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
      </Field>
      <Feedback error={error} notice={notice} />
      <Button type="submit">
        <Icon name="lock" />
        {t("settings.password.submit")}
      </Button>
    </Panel>
  )
}

function ResetPasswordDialog({
  onClose,
  onDone,
  user
}: {
  readonly user: User
  readonly onDone: () => void
  readonly onClose: () => void
}) {
  const { t } = useI18n()
  const dialog = useModalDialog()
  const titleId = useId()
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const result = await attempt(() => api.users.resetPassword({ params: { id: user.id }, payload: { newPassword: password } }))
    if (result.ok) return onDone()
    setError(result.error)
    setBusy(false)
  }

  return (
    <Dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <form onSubmit={submit}>
        <DialogHead
          title={t("settings.users.resetTitle", { name: user.displayName })}
          titleId={titleId}
          closeLabel={t("common.cancel")}
          onClose={onClose}
        />
        <Field>
          {t("settings.users.password")}
          <Input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            data-autofocus
            aria-describedby={`${titleId}-hint`}
          />
        </Field>
        <Hint id={`${titleId}-hint`}>{t("settings.users.resetHint")}</Hint>
        {error !== null && <ErrorText role="alert">{error}</ErrorText>}
        <Actions className="m-0 justify-end">
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            <Icon name="lock" />
            {t("settings.users.resetSubmit")}
          </Button>
        </Actions>
      </form>
    </Dialog>
  )
}

function UsersSection({ self }: { readonly self: User }) {
  const { t } = useI18n()
  const [users, setUsers] = useState<ReadonlyArray<User>>([])
  const [username, setUsername] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [password, setPassword] = useState("")
  const [role, setRole] = useState<Role>("member")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [resetting, setResetting] = useState<User | null>(null)
  const { ask, dialog: confirmDialog } = useConfirm()

  const load = useCallback(async () => {
    const result = await attempt(() => api.users.list())
    if (result.ok) setUsers(result.value)
    else setError(result.error)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const show = (change: UserChange) => {
    if (change.users !== null) setUsers(change.users)
    if (change.error !== null) setError(change.error)
  }

  const create = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setNotice(null)
    const change = await createUser(api, { username, displayName, password, role })
    if (change.applied) {
      setUsername("")
      setDisplayName("")
      setPassword("")
      setNotice(t("settings.users.created"))
    }
    show(change)
  }

  const reset = (user: User) => {
    setError(null)
    setNotice(null)
    setResetting(user)
  }

  const remove = async (user: User) => {
    const confirmed = await ask({
      title: t("settings.users.deleteConfirm", { name: user.displayName }),
      confirmLabel: t("settings.users.delete")
    })
    if (!confirmed) return
    setError(null)
    setNotice(null)
    show(await deleteUser(api, user))
  }

  return (
    <Panel className="mt-4">
      <H2>{t("settings.users.title")}</H2>
      <ItemList>
        {users.map((user) => (
          <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 dashed-b py-[0.4rem]">
            <span>
              <strong>{user.displayName}</strong>{" "}
              <Hint as="span">
                @{user.username}
                {user.role === "admin" ? ` · ${t("settings.users.adminTag")}` : ""}
              </Hint>
            </span>
            <RowActions>
              <Button onClick={() => reset(user)}>
                <Icon name="lock" />
                {t("settings.users.resetPassword")}
              </Button>
              {user.id !== self.id && (
                <Button variant="danger" onClick={() => void remove(user)}>
                  <Icon name="trash" />
                  {t("settings.users.delete")}
                </Button>
              )}
            </RowActions>
          </li>
        ))}
      </ItemList>
      <form onSubmit={create}>
        <H3>{t("settings.users.add")}</H3>
        <FieldRow>
          <Field>
            {t("settings.users.username")}
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" required />
          </Field>
          <Field>
            {t("settings.users.displayName")}
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={60} />
          </Field>
          <Field>
            {t("settings.users.password")}
            <Input
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <Field>
            {t("settings.users.role")}
            <Select
              value={role}
              onChange={setRole}
              options={[
                { value: "member", label: t("settings.users.role.member") },
                { value: "admin", label: t("settings.users.role.admin") }
              ]}
            />
          </Field>
        </FieldRow>
        <Feedback error={error} notice={notice} />
        <Button type="submit">
          <Icon name="plus" />
          {t("settings.users.create")}
        </Button>
      </form>
      {confirmDialog}
      {resetting !== null && (
        <ResetPasswordDialog
          user={resetting}
          onClose={() => setResetting(null)}
          onDone={() => {
            setNotice(t("settings.users.resetDone", { name: resetting.displayName }))
            setResetting(null)
          }}
        />
      )}
    </Panel>
  )
}

function AiSection({ admin }: { readonly admin: boolean }) {
  const { t } = useI18n()
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.ai.status().then(
      (status) => setConfigured(status.configured),
      (cause) => setError(errorMessage(cause))
    )
  }, [])

  return (
    <Panel className="mt-4">
      <H2>{t("settings.ai.title")}</H2>
      <p>{configured === null ? t("settings.ai.checking") : configured ? t("settings.ai.enabled") : t("settings.ai.disabled")}</p>
      <Hint>{t("settings.ai.hint")}</Hint>
      {configured === false && <Hint>{admin ? t("settings.ai.setup") : t("settings.ai.askAdmin")}</Hint>}
      <Feedback error={error} notice={null} />
      {admin && <AiUsagePanel />}
    </Panel>
  )
}

function DataSection() {
  const { t } = useI18n()
  const { reload } = useRecipes()
  const online = useOnline()
  const fileInput = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const exportAll = async () => {
    setError(null)
    setNotice(null)
    setBusy(true)
    const result = await exportBackup(api, new Date())
    setBusy(false)
    if (result.ok) downloadFile(result.value.filename, result.value.content, result.value.type)
    else setError(result.error)
  }

  const importAll = async (file: File) => {
    setPending(null)
    setError(null)
    setNotice(null)
    setBusy(true)
    const result = await importBackup(api, file)
    if (!result.ok) {
      setBusy(false)
      return setError(
        result.reason === "invalidFile"
          ? t("settings.data.invalidFile")
          : result.reason === "unsupportedFormat"
            ? t("settings.data.unsupportedFormat", { found: result.found ?? t("settings.data.noFormat"), expected: BACKUP_FORMAT })
            : result.error
      )
    }
    await reload()
    setBusy(false)
    setNotice(t("settings.data.imported", { count: result.imported }))
  }

  return (
    <Panel className="mt-4">
      <H2>{t("settings.data.title")}</H2>
      <Hint>{t("settings.data.hint")}</Hint>
      <Hint>{t("settings.data.format", { format: BACKUP_FORMAT })}</Hint>
      <Actions>
        <Button disabled={!online || busy} onClick={() => void exportAll()}>
          <Icon name="download" />
          {t("settings.data.export")}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file !== undefined) setPending(file)
            e.target.value = ""
          }}
        />
        <Button disabled={!online || busy} onClick={() => fileInput.current?.click()}>
          <Icon name="upload" />
          {busy ? t("settings.data.importing") : t("settings.data.import")}
        </Button>
      </Actions>
      <Feedback error={error} notice={notice} />
      {pending !== null && (
        <ConfirmDialog
          title={t("settings.data.confirmTitle", { name: pending.name })}
          confirmLabel={t("settings.data.confirmImport")}
          cancelLabel={t("common.cancel")}
          onConfirm={() => void importAll(pending)}
          onCancel={() => setPending(null)}
        >
          <p>{t("settings.data.confirmBody")}</p>
        </ConfirmDialog>
      )}
    </Panel>
  )
}

export function SettingsPage() {
  const user = useUser()
  const { signOut } = useSession()
  const online = useOnline()
  const { t } = useI18n()
  return (
    <div>
      <H1 className="mb-0">{t("settings.title")}</H1>
      <Panel className="mt-4">
        <H2>{t("settings.display.title")}</H2>
        <LanguagePicker />
        <Hint>{t("settings.display.hint")}</Hint>
      </Panel>
      <Panel className="mt-4">
        <H2>{t("settings.account.title")}</H2>
        <p>
          {t("settings.account.signedInAs")} <strong>{user.displayName}</strong> <Hint as="span">@{user.username}</Hint>
        </p>
        <Button onClick={() => void signOut()}>
          <Icon name="logout" />
          {t("settings.account.signOut")}
        </Button>
      </Panel>
      {online && <PasswordSection />}
      {online && user.role === "admin" && <UsersSection self={user} />}
      {online && <AiSection admin={user.role === "admin"} />}
      <DataSection />
    </div>
  )
}
