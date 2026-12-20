<p align="center">
  <img src="web/public/icons8-open-book-color-pixels-96.png" alt="Popote logo" width="96" height="96">
</p>

<h1 align="center">Popote</h1>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <a href="https://github.com/Axel-Duval/popote/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Axel-Duval/popote/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/Axel-Duval/popote/pkgs/container/popote"><img alt="Docker" src="https://img.shields.io/badge/docker-ghcr.io-blue?logo=docker&logoColor=white"></a>
  <a href="https://react.dev"><img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white"></a>
  <a href="https://effect.website"><img alt="Effect 4" src="https://img.shields.io/badge/Effect-4-black"></a>
  <a href="https://www.typescriptlang.org"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white"></a>
  <img alt="Self-hosted" src="https://img.shields.io/badge/self--hosted-%E2%9C%93-green">
</p>

**Popote** is a self-hosted recipe book for a household: save your recipes, find them again, cook them step by step on a tablet, and share them with a link. It runs in a single Docker container with a SQLite database. Sign-in goes through your own OpenID Connect provider (Pocket ID, Authelia, Keycloak...), and the AI features are optional.

The interface is available in **French** and **English**.

> [!NOTE]
> Popote has no passwords of its own: everyone signs in through the household's OpenID Connect provider, see [Sign-in (OpenID Connect)](#sign-in-openid-connect).
> Each person gets an account on their first sign-in, the first one being the administrator.
> It is made to run on your home network or behind an HTTPS reverse proxy, see [Access from outside the machine](#access-from-outside-the-machine).

![Popote: the recipe list](docs/screenshots/list.webp)

---

## Features

- **Recipes**: title, description, ingredients (quantities and units), steps with an optional photo each, prep and cook times, servings, photo, tags, seasons, personal notes.

  <img src="docs/screenshots/recipe.webp" alt="A recipe page" width="560">

- **Rescaled quantities**: ingredients follow the number of servings.
- **Search and filters**: text search (title, ingredients, tags), filters by tag, season and total time, in a side column on large screens. The current season is highlighted, and recipes without a season are still shown.
- **Cooking mode**: made for tablets. Checkable ingredients, then one step at a time in very large type with its photo and the ingredients it mentions, touch navigation (buttons, swipe) or keyboard. The screen stays on while it is open.

  <img src="docs/screenshots/cook-ingredients.webp" alt="Cooking mode: ingredients" width="380"> <img src="docs/screenshots/cook-step.webp" alt="Cooking mode: a step" width="380">

- **Nutrition**: energy, protein, carbohydrates and fat per serving, computed from the Anses Ciqual table, which is bundled.

  <img src="docs/screenshots/nutrition.webp" alt="Nutrition calculation" width="700">

- **Import from a link**: paste the address of a recipe page, or share it from the installed Android app. The form is pre-filled and nothing is saved before you review it.
- **AI assistant** (optional): Gemini, OpenAI or Anthropic. Correction and rewording, automatic description, tag and season suggestions, import from pasted text, a photo or a PDF. Every result can be undone before saving.

  <img src="docs/screenshots/import.webp" alt="Import a recipe with AI" width="460"> <img src="docs/screenshots/editor.webp" alt="Recipe editor with AI suggestions" width="460">

- **Reviews**: 1 to 5 hearts with an optional comment, and the average rating on the cards.
- **Sharing**: a secret, read-only, revocable link that needs no account. Personal notes are never exposed.
- **Households**: one account per person, created on their first sign-in through your OpenID Connect provider, with administrators who can promote or remove the others.
- **Backup and export**: JSON export and import of everything (photos, notes and reviews included), Markdown and PDF export per recipe. Administrators also follow the AI token consumption.

  <img src="docs/screenshots/settings.webp" alt="Settings: AI usage and backup" width="700">

- **Installable PWA**: works offline for the recipes already loaded, and offers to update when a new version is released.

  <img src="docs/screenshots/mobile.webp" alt="Popote on a phone" width="520">

### Feature details

**Nutrition calculation.** Each ingredient is matched to a Ciqual food (automatic suggestion, by the AI when it is configured, editable by search). Its weight is deduced from the unit or from an average weight per piece, or typed in. Volumes are counted as water. The table is bundled, so the calculation works without any external service.

**Import from a link.** The form is pre-filled (title, description, servings, times, ingredients, steps, tags, published nutrition values, photo) and the original link is added to the personal notes. Most recipe sites publish their recipe as structured data (schema.org), which is read without AI; their categories are then used as tags only if the household already uses them (or has no tag yet). When the AI is configured, it also splits the ingredients (quantity, unit, name), picks tags and seasons, and reads pages without structured data. The server only downloads public addresses (no local network), and some sites block bots.

**Consistent tags.** When the AI proposes tags (suggestion or import), it receives all the household's tags, from most to least used, and picks from them first. A new tag is only created for a notion that is missing and follows the same conventions. Variants of an existing tag (case, accents, plural) are brought back to the household's spelling.

**Reviews.** Each account can edit its own review at any time, and an administrator can delete any review. Reviews are not visible through share links. On import, each review is attached to the account with the same username, otherwise to a "former account" placeholder.

---

## Requirements

- [Docker](https://docs.docker.com/get-docker/) with Compose, for production.
- Node.js 24 or newer and [pnpm](https://pnpm.io), only for local development.
- Optional: an API key for Gemini, OpenAI or Anthropic, for the AI features.

---

## Quick start

### Option A: the published image

```sh
docker run -d \
  --name popote \
  -p 4242:4242 \
  -v popote-data:/data \
  -e PUBLIC_URL=https://popote.example.com \
  -e OIDC_ISSUER=https://id.example.com \
  -e OIDC_CLIENT_ID=your_client_id \
  -e OIDC_CLIENT_SECRET=your_client_secret \
  --restart unless-stopped \
  ghcr.io/axel-duval/popote:latest
```

Create the client in your provider first, see [Sign-in (OpenID Connect)](#sign-in-openid-connect).

To enable the AI features, add `-e AI_PROVIDER=openai -e AI_API_KEY=your_key` (see [Configuration](#configuration)).

### Option B: Docker Compose (build from source)

```sh
git clone https://github.com/Axel-Duval/popote
cd popote
cp .env.example .env   # then fill in PUBLIC_URL and the OIDC_* values
docker compose up -d --build
```

The application is available at `PUBLIC_URL`. The first person to sign in becomes the administrator.

The data (SQLite database `popote.db`) lives in the Docker volume `popote-data`, mounted on `/data`. To back up, use the JSON export in the settings or copy the `popote.db` file from the volume.

---

## Configuration

Copy [`.env.example`](.env.example) to `.env` to change these values; Docker Compose and `pnpm run dev:server` both read it.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4242` | Listening port (used inside and outside the container with Compose) |
| `DATA_DIR` | `/data` | Database folder |
| `PUBLIC_URL` | _(required)_ | Address Popote is reached at, e.g. `https://popote.example.com`; cookies are `Secure` when it is https |
| `OIDC_ISSUER` | _(required)_ | Issuer of the OpenID Connect provider, e.g. `https://id.example.com` |
| `OIDC_CLIENT_ID` | _(required)_ | Client ID of Popote in the provider |
| `OIDC_CLIENT_SECRET` | _(required)_ | Client secret of Popote in the provider |
| `AI_PROVIDER` | `gemini` | AI provider: `gemini`, `openai` or `anthropic` |
| `AI_API_KEY` | _(empty)_ | API key of the provider; the AI features are disabled without it |
| `AI_MODEL` | _(provider default)_ | Model name; defaults to `gemini-flash-lite-latest`, `gpt-4o-mini` or `claude-haiku-4-5` |

### Sign-in (OpenID Connect)

Popote has no passwords: it delegates sign-in to an OpenID Connect provider such as [Pocket ID](https://pocket-id.org), Authelia, Authentik or Keycloak.
The server does not start without the four `PUBLIC_URL` and `OIDC_*` variables.

In the provider, create a confidential client (not public) for Popote:

- Callback (redirect) URL: `<PUBLIC_URL>/api/auth/oidc/callback`, e.g. `https://popote.example.com/api/auth/oidc/callback`.
- PKCE: enabled (Popote always sends it).
- Scopes: `openid profile email`.

Then copy its client ID and secret into `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`, and the provider's address into `OIDC_ISSUER` (with Pocket ID, its `APP_URL`).

How accounts work:

- An account is created the first time someone signs in. The very first one is the administrator, the next ones are members.
- An account is tied to the provider's stable identifier (`sub`), not to the email or username. The username comes from `preferred_username` (with a numeric suffix if it is already taken) and the display name from `name`, updated at each sign-in.
- Who may sign in is decided in the provider. With Pocket ID, restrict the client to a user group ("Allowed user groups").
- Administrators promote or remove accounts in Settings. A removed account is created again if that person signs in again, so remove their access in the provider too.
- Sessions last 30 days. Signing out of Popote does not sign out of the provider.
- When a session expires while the app is open, signing in again happens in a popup, so nothing in progress is lost.

`OIDC_ISSUER` should be https. An `http://` issuer is accepted, with a warning at startup, for a provider reached on a trusted network or on the same machine.

> [!IMPORTANT]
> Upgrading from a version with passwords removes the existing accounts and sessions: they cannot be matched to an identity of the provider safely.
> Recipes, photos, notes and reviews are kept; reviews and recipes simply lose their author.
> Export a JSON backup first if you want reviews to be attached again by username after everyone has signed in.

### Language

The interface follows the browser language on first load; it can be changed in Settings (or on the sign-in screen) and is remembered on the device. The AI instructions are written in English, and the model writes in the interface language of the person asking, translating the content when needed (an English user importing a French recipe gets it in English). Tags are the exception: they are shared by the household, so new ones follow the conventions of its existing tags.

### Artificial intelligence

The provider and its key come from environment variables only (see `.env.example`), for example `AI_PROVIDER=openai` and `AI_API_KEY=...`; restart the server after changing them.

| Provider | `AI_PROVIDER` | Default model |
| --- | --- | --- |
| Google Gemini | `gemini` | `gemini-flash-lite-latest` |
| OpenAI | `openai` | `gpt-4o-mini` |
| Anthropic | `anthropic` | `claude-haiku-4-5` |

- Administrators see token consumption in Settings, "Artificial intelligence" section (24 hours, 30 days, total), broken down by day, by feature and by person, as reported by the provider on each call. An answer that does not match the expected format is not counted.
- Without a key, the AI buttons are not displayed.
- The key is never stored in the database nor sent to the browser, and calls to the provider are made from the server.
- The texts and photos involved in an AI action are sent to the chosen provider's API (Google, OpenAI or Anthropic), as is the content of pages imported from a link. For the nutrition calculation, only ingredient names and candidate Ciqual food names are sent.
- Importing a PDF depends on the provider and model supporting PDF input.

### Access from outside the machine

Offline mode, installation as an app and link sharing to Popote require a secure context: `localhost` or HTTPS.
To reach it from other devices, put the application behind an HTTPS reverse proxy (Caddy, Traefik, nginx) and set `PUBLIC_URL` to its https address: the cookies are then `Secure`.

The server already sends a strict `Content-Security-Policy` (everything from its own origin), `Referrer-Policy: no-referrer` and `X-Content-Type-Options: nosniff` on every response, and `X-Robots-Tag: noindex, nofollow` on share links. Keep them if your proxy adds headers of its own.

---

## Local development

```sh
pnpm install
pnpm run dev:server   # API on http://localhost:4242 (data in ./data), needs PUBLIC_URL and OIDC_* in .env
pnpm run dev:web      # interface on http://localhost:5173, proxied to the API
```

The version of pnpm is pinned in `package.json`; `corepack enable` installs it.

Signing in needs an OpenID Connect provider. A local Pocket ID is enough:

```sh
docker run -d --name pocket-id -p 1411:1411 -v pocket-id-data:/app/data \
  -e APP_URL=http://localhost:1411 -e ENCRYPTION_KEY=$(openssl rand -hex 32) \
  ghcr.io/pocket-id/pocket-id:latest
```

Create its administrator at <http://localhost:1411/setup>, then a client with the callback URL `http://localhost:5173/api/auth/oidc/callback`, and set `PUBLIC_URL=http://localhost:5173` and `OIDC_ISSUER=http://localhost:1411` in `.env`.
The tests do not need it: they sign in through an in-memory provider (`src/server/test-oidc.ts`).

| Command | Purpose |
| --- | --- |
| `pnpm run dev:server` | API with file watching |
| `pnpm run dev:web` | Vite dev server for the interface |
| `pnpm run typecheck` | Type-check the server and the interface |
| `pnpm run lint` | Lint the code (oxlint) |
| `pnpm run format` | Format the code (oxfmt); `pnpm run format:check` only checks it |
| `pnpm test` | Run the tests (Vitest) |
| `pnpm run build` | Build the server and the interface into `dist/` |

The Ciqual table is extracted into `src/server/ciqual-foods.ts`. To move to a new version, download `alim_*.xml` and `compo_*.xml` from [Zenodo](https://doi.org/10.5281/zenodo.17550133), then run `node scripts/import-ciqual.ts <alim.xml> <compo.xml>`.

---

## Tech stack

| Tool | Role |
| --- | --- |
| [Effect](https://effect.website) 4 | Server: services, layers, `HttpApi`, schemas, AI through `effect/ai` |
| SQLite (`@effect/sql-sqlite-node`) | Storage, one file |
| [React](https://react.dev) 19 + [Vite](https://vite.dev) | Interface |
| [Tailwind CSS](https://tailwindcss.com) 4 | Styles, through a small component library in `web/src/ui` |
| [Iconify](https://iconify.design) + Memory icons | Pixel-art icons |
| [sharp](https://sharp.pixelplumbing.com) | Photo thumbnails |
| [Vitest](https://vitest.dev) | Tests |

### Architecture

- `src/shared`: schemas (Effect Schema), HTTP API definition (`HttpApi`) and pure logic shared with the interface (search, quantities, Markdown).
- `src/server`: Effect server (services, layers, `HttpApi`, SQLite through `@effect/sql-sqlite-node`). AI calls go through the `effect/ai` `LanguageModel` service (`Llm.ts`): OpenAI and Anthropic use the official `@effect/ai-openai` and `@effect/ai-anthropic` packages, while Gemini uses a small in-repo adapter (`GeminiLanguageModel.ts`) because `@effect/ai-google` only supports Effect 3 (it requires `effect@^3`). When a version for Effect 4 is published, the adapter can be replaced by the official package.
- `web`: React + Vite interface. It consumes the API as JSON and only shares types with the server: Effect is not bundled in the browser. Its client (`web/src/lib/api.ts`) is derived from the shared `HttpApi` definition. After changing `src/shared/api.ts`, run `node web/scripts/generate-api-routes.ts` to regenerate the route table; `pnpm run typecheck` fails until it is up to date.

Search runs client-side on the full list of recipes, which makes it available offline.

**Photos.** They are stored in SQLite as uploaded (the browser resizes them to 1600 px before sending). The server also keeps a 640 px JPEG thumbnail of each recipe photo, made with `sharp` (native module with prebuilt binaries) when the photo is saved or imported, or on first request for photos stored before; the recipe list uses it, the recipe page the full photo. Photo URLs carry a `?v=` version, and the server answers them with `Cache-Control: private, max-age=31536000, immutable` when it is the current version, otherwise `no-cache` with an `ETag` (304 on `If-None-Match`). Backups do not contain thumbnails.

**Translations.** Interface texts live in `web/src/i18n/messages`: one dictionary per domain and per language (`fr` is the reference, `en` must have exactly the same keys, otherwise `pnpm run typecheck` fails). To add a language, add it to `src/shared/locale.ts` (including its English name, used in AI prompts) and create the matching dictionaries. The code itself, including comments, logs, server error messages and AI prompts, is written in English; French only appears as an interface translation.

---

## Docker details

### Image

```
ghcr.io/axel-duval/popote:latest   # latest release
ghcr.io/axel-duval/popote:1.2.3    # a specific release
ghcr.io/axel-duval/popote:1.2      # latest patch of a minor version
ghcr.io/axel-duval/popote:1        # latest minor of a major version
```

The image is built for `linux/amd64` and `linux/arm64` (Raspberry Pi included).

### Build

The `Dockerfile` has two stages, both on `node:24-slim`: the first installs the dependencies and builds the server and the interface, the second only keeps what is needed to run (production dependencies and `dist/`). A health check calls `/api/health`.

### CI/CD: GitHub Actions

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) type-checks, lints and runs the tests on every pull request and every push to `main`.

Releases are manual: in the **Actions** tab, run the [`Release`](.github/workflows/release.yml) workflow from `main` and choose `patch`, `minor` or `major` (or `current` to release the version already in `package.json`). It runs the tests, bumps `version` in `package.json`, creates the `vX.Y.Z` tag, pushes the multi-arch image to GHCR and publishes a GitHub release with generated notes.

---

## Contributing

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). To report a security vulnerability, see [SECURITY.md](SECURITY.md).

1. Fork the repository
2. Create a feature branch: `git checkout -b feat/my-feature`
3. Run `pnpm run typecheck`, `pnpm run lint`, `pnpm run format:check` and `pnpm test`
4. Open a pull request

---

## License

[MIT](LICENSE). The third-party data and assets listed below remain subject to their own licenses.

## Credits

- Nutrition values: Anses. 2025. Ciqual food composition table. [doi:10.5281/zenodo.17550133](https://doi.org/10.5281/zenodo.17550133).
- App icon and logo: "Open Book" (pixels, color) by [Icons8](https://icons8.com).
- Interface icons: [Memory Icons](https://pictogrammers.com/library/memory/) by Pictogrammers.
- Fonts (SIL Open Font License): [Nunito](https://fonts.google.com/specimen/Nunito) for the interface and [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) for the title, through `@fontsource-variable`.
