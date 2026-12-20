import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node"
import { Effect, Layer } from "effect"
import { SqlClient } from "effect/sql"

export const migrations = {
  "0001_init": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* sql`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        displayName TEXT NOT NULL,
        passwordHash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
        createdAt TEXT NOT NULL
      )
    `
    yield* sql`
      CREATE TABLE sessions (
        tokenHash TEXT PRIMARY KEY,
        userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expiresAt INTEGER NOT NULL
      )
    `
    yield* sql`
      CREATE TABLE recipes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        servings INTEGER NOT NULL,
        prepMinutes INTEGER,
        cookMinutes INTEGER,
        ingredients TEXT NOT NULL,
        steps TEXT NOT NULL,
        tags TEXT NOT NULL,
        notes TEXT NOT NULL,
        nutrition TEXT,
        createdBy TEXT REFERENCES users(id) ON DELETE SET NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      )
    `
    yield* sql`
      CREATE TABLE photos (
        recipeId TEXT PRIMARY KEY REFERENCES recipes(id) ON DELETE CASCADE,
        data BLOB NOT NULL,
        updatedAt INTEGER NOT NULL
      )
    `
    yield* sql`
      CREATE TABLE shares (
        id TEXT PRIMARY KEY,
        recipeId TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        token TEXT NOT NULL UNIQUE,
        createdAt TEXT NOT NULL
      )
    `
  }),
  "0002_steps_seasons_ai": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* sql`ALTER TABLE recipes ADD COLUMN seasons TEXT NOT NULL DEFAULT '[]'`
    // Steps become objects with a stable id so each one can own a photo.
    yield* sql`
      UPDATE recipes SET steps = (
        SELECT json_group_array(json_object('id', stepId, 'text', value))
        FROM (SELECT lower(hex(randomblob(8))) AS stepId, value FROM json_each(recipes.steps) ORDER BY key)
      )
    `
    yield* sql`
      CREATE TABLE step_photos (
        recipeId TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        stepId TEXT NOT NULL,
        data BLOB NOT NULL,
        updatedAt INTEGER NOT NULL,
        PRIMARY KEY (recipeId, stepId)
      )
    `
    yield* sql`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`
  }),
  "0003_reviews": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    // One review per person and recipe; reviews outlive their author's account, like recipes.
    yield* sql`
      CREATE TABLE reviews (
        id TEXT PRIMARY KEY,
        recipeId TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        userId TEXT REFERENCES users(id) ON DELETE SET NULL,
        rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        comment TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL,
        UNIQUE (recipeId, userId)
      )
    `
  }),
  "0004_ai_usage": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    // One row per AI response, to report token consumption to admins.
    yield* sql`
      CREATE TABLE ai_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT NOT NULL,
        userId TEXT REFERENCES users(id) ON DELETE SET NULL,
        feature TEXT NOT NULL,
        model TEXT NOT NULL,
        inputTokens INTEGER NOT NULL,
        outputTokens INTEGER NOT NULL
      )
    `
    yield* sql`CREATE INDEX ai_usage_at ON ai_usage (at)`
  }),
  "0005_drop_stored_api_key": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    // The AI API key now comes from the environment: the key stored by earlier versions is erased.
    yield* sql`DROP TABLE settings`
  }),
  "0006_photo_thumbnails": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    // Recipe photos scaled down for lists. NULL until generated: photos stored before this migration get theirs on first request.
    yield* sql`ALTER TABLE photos ADD COLUMN thumb BLOB`
  }),
  "0007_oidc_accounts": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    // Sign-in moves to OpenID Connect and passwords go away: an account is now the identity (issuer, subject) its
    // provider vouches for. Accounts from before cannot be matched to one safely, so they are removed. Recipes,
    // reviews and AI usage are kept and lose their author (ON DELETE SET NULL); sessions go with their account.
    yield* sql`DELETE FROM users`
    yield* sql`DROP TABLE users`
    yield* sql`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        issuer TEXT NOT NULL,
        subject TEXT NOT NULL,
        username TEXT NOT NULL UNIQUE,
        displayName TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
        createdAt TEXT NOT NULL,
        UNIQUE (issuer, subject)
      )
    `
  })
}

const Migrations = SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) })

// Foreign keys are enabled per connection, so the pragma runs on the live client.
const ForeignKeys = Layer.effectDiscard(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* sql`PRAGMA foreign_keys = ON`
  })
)

export const databaseLayer = (filename: string) =>
  Migrations.pipe(Layer.provideMerge(ForeignKeys), Layer.provideMerge(SqliteClient.layer({ filename })))
