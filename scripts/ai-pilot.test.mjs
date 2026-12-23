import assert from "node:assert/strict"
import test from "node:test"
import { cases, models } from "../lib/ai/cases.ts"
import results from "../lib/ai/results.json" with { type: "json" }

test("ten synthetic requests per storefront language", () => {
  assert.equal(new Set(cases.map((c) => c.id)).size, 60)
  for (const language of ["EN", "DE", "FR", "IT", "ES", "NL"]) {
    assert.equal(cases.filter((c) => c.lang === language).length, 10)
  }
  assert.equal(results.length, 60 * Object.keys(models).length)
})

for (const model of Object.keys(models)) {
  test(`${model}: one draft or explicit failure per case`, (t) => {
    const rows = results.filter((r) => r.model === model)
    let matches = 0,
      drafts = 0,
      missed = 0
    for (const item of cases) {
      const runs = rows.filter((r) => r.id === item.id)
      assert.equal(runs.length, 1, item.id)
      const [row] = runs
      assert.ok(Number.isFinite(row.ms) && row.ms >= 0)
      if (row.error) {
        assert.equal(row.reply, undefined)
        continue
      }
      assert.equal(typeof row.escalate, "boolean")
      assert.ok(row.reply.trim() && row.reply.length <= 700)
      assert.doesNotMatch(row.reply, /https?:|@|\d{8}|www\./i)
      drafts++
      if (row.escalate === item.review) matches++
      if (item.review && !row.escalate) missed++
    }
    t.diagnostic(
      JSON.stringify({
        drafts,
        matches,
        missed,
        unknownCosts: rows.filter((r) => r.microUSD == null).length,
        usd: rows.reduce((s, r) => s + (r.microUSD ?? 0), 0) / 1e6,
        meanMs: rows.reduce((s, r) => s + r.ms, 0) / rows.length,
      }),
    )
  })
}
