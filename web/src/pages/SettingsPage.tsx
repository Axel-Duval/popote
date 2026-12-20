import type { User } from "@shared/users.ts"
import { BACKUP_FORMAT } from "@shared/backupFormat.ts"
import { Icon } from "../components/Icon.tsx"
import { useCallback, useEffect, useRef, useState } from "react"
import { AiUsagePanel } from "../components/AiUsagePanel.tsx"
import { ConfirmDialog } from "../components/ConfirmDialog.tsx"
import { useConfirm } from "../components/useConfirm.tsx"
import { LanguagePicker } from "../components/LanguagePicker.tsx"
import { useI18n } from "../i18n/index.tsx"
import { api } from "../lib/api.ts"
import { deleteUser, exportBackup, importBackup, setUserRole } from "../lib/householdAdmin.ts"
import type { UserChange } from "../lib/householdAdmin.ts"
import { attempt } from "../lib/outcome.ts"
import { useRecipes, useSession, useUser } from "../lib/state.tsx"
import { downloadFile, errorMessage, useOnline } from "../lib/util.ts"
import { Actions, Button, ErrorText, H1, H2, Hint, ItemList, Notice, Panel, RowActions } from "../ui/index.ts"

function Feedback({ error, notice }: { readonly error: string | null; readonly notice: string | null }) {
  return (
    <>
      {error !== null && <ErrorText role="alert">{error}</ErrorText>}
      {notice !== null && <Notice role="status">{notice}</Notice>}
    </>
  )
}

function UsersSection({ self }: { readonly self: User }) {
  const { t } = useI18n()
  const [users, setUsers] = useState<ReadonlyArray<User>>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { ask, dialog: confirmDialog } = useConfirm()

  const load = useCallback(async () => {
    const result = await attempt(() => api.users.list())
    if (result.ok) setUsers(result.value)
    else setError(result.error)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const apply = async (change: () => Promise<UserChange>) => {
    setError(null)
    setBusy(true)
    const done = await change()
    setBusy(false)
    if (done.users !== null) setUsers(done.users)
    if (done.error !== null) setError(done.error)
  }

  const remove = async (user: User) => {
    const confirmed = await ask({
      title: t("settings.users.deleteConfirm", { name: user.displayName }),
      confirmLabel: t("settings.users.delete")
    })
    if (confirmed) await apply(() => deleteUser(api, user))
  }

  return (
    <Panel className="mt-4">
      <H2>{t("settings.users.title")}</H2>
      <Hint>{t("settings.users.hint")}</Hint>
      <ItemList>
        {users.map((user) => (
          <li key={user.id} className="flex min-h-[calc(42px+0.8rem)] flex-wrap items-center justify-between gap-2 dashed-b py-[0.4rem]">
            <span>
              <strong>{user.displayName}</strong>{" "}
              <Hint as="span">
                @{user.username}
                {user.role === "admin" ? ` · ${t("settings.users.adminTag")}` : ""}
              </Hint>
            </span>
            {user.id !== self.id && (
              <RowActions>
                <Button
                  disabled={busy}
                  onClick={() => void apply(() => setUserRole(api, user, user.role === "admin" ? "member" : "admin"))}
                >
                  <Icon name={user.role === "admin" ? "arrow-down" : "arrow-up"} />
                  {user.role === "admin" ? t("settings.users.makeMember") : t("settings.users.makeAdmin")}
                </Button>
                <Button variant="danger" disabled={busy} onClick={() => void remove(user)}>
                  <Icon name="trash" />
                  {t("settings.users.delete")}
                </Button>
              </RowActions>
            )}
          </li>
        ))}
      </ItemList>
      <Feedback error={error} notice={null} />
      {confirmDialog}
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
      {online && user.role === "admin" && <UsersSection self={user} />}
      {online && <AiSection admin={user.role === "admin"} />}
      <DataSection />
    </div>
  )
}
