import { Clock, Context, Effect, Layer, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { AiFeature, AiUsageReport, TokenCount } from "../shared/ai.ts"
import type { UserId } from "../shared/users.ts"

const DAY_MS = 24 * 60 * 60 * 1000

const Counts = { calls: Schema.Int, inputTokens: Schema.Int, outputTokens: Schema.Int }
const SUMS = "COUNT(*) AS calls, COALESCE(SUM(inputTokens), 0) AS inputTokens, COALESCE(SUM(outputTokens), 0) AS outputTokens"

export interface UsageEntry {
  readonly feature: AiFeature
  readonly model: string
  readonly userId: UserId | null
  readonly inputTokens: number
  readonly outputTokens: number
}

export class AiUsage extends Context.Service<
  AiUsage,
  {
    record(entry: UsageEntry): Effect.Effect<void>
    readonly report: Effect.Effect<AiUsageReport>
  }
>()("popote/server/AiUsage") {
  static readonly layer = Layer.effect(
    AiUsage,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const sums = sql.literal(SUMS)

      const record = (entry: UsageEntry) =>
        Effect.gen(function* () {
          const at = new Date(yield* Clock.currentTimeMillis).toISOString()
          yield* sql`
            INSERT INTO ai_usage (at, userId, feature, model, inputTokens, outputTokens)
            VALUES (${at}, ${entry.userId}, ${entry.feature}, ${entry.model}, ${entry.inputTokens}, ${entry.outputTokens})
          `
        }).pipe(Effect.orDie, Effect.withSpan("AiUsage.record"))

      const totalSince = SqlSchema.findOne({
        Request: Schema.String,
        Result: Schema.Struct(Counts),
        execute: (since) => sql`SELECT ${sums} FROM ai_usage WHERE at >= ${since}`
      })
      const byDay = SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ date: Schema.String, ...Counts }),
        execute: (since) => sql`SELECT substr(at, 1, 10) AS date, ${sums} FROM ai_usage WHERE at >= ${since} GROUP BY date ORDER BY date`
      })
      const byFeature = SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ feature: AiFeature, ...Counts }),
        execute: (since) =>
          sql`
            SELECT feature, ${sums} FROM ai_usage WHERE at >= ${since}
            GROUP BY feature ORDER BY SUM(inputTokens + outputTokens) DESC
          `
      })
      const byUser = SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ displayName: Schema.NullOr(Schema.String), ...Counts }),
        execute: (since) =>
          sql`
            SELECT u.displayName AS displayName, COUNT(*) AS calls, COALESCE(SUM(a.inputTokens), 0) AS inputTokens,
                   COALESCE(SUM(a.outputTokens), 0) AS outputTokens
            FROM ai_usage a LEFT JOIN users u ON u.id = a.userId WHERE a.at >= ${since}
            GROUP BY a.userId ORDER BY SUM(a.inputTokens + a.outputTokens) DESC
          `
      })

      const report = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        const iso = (ms: number) => new Date(ms).toISOString()
        const monthAgo = iso(now - 30 * DAY_MS)
        return new AiUsageReport({
          lastDay: new TokenCount(yield* totalSince(iso(now - DAY_MS))),
          lastMonth: new TokenCount(yield* totalSince(monthAgo)),
          total: new TokenCount(yield* totalSince("")),
          days: yield* byDay(monthAgo),
          byFeature: yield* byFeature(monthAgo),
          byUser: yield* byUser(monthAgo)
        })
      }).pipe(Effect.orDie, Effect.withSpan("AiUsage.report"))

      return AiUsage.of({ record, report })
    })
  )
}
