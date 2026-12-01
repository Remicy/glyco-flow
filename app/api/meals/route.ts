import { mealAuth } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { createMeal, listMeals } from "@/lib/store"
import { parseMeal } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET(req: Request) {
  return handle(async () => {
    if (!(await mealAuth(req))) return jsonError(401, "unauthorized", "授權失敗")
    const sinceRaw = new URL(req.url).searchParams.get("since")
    let since: number | undefined
    if (sinceRaw) {
      const t = Date.parse(sinceRaw)
      if (Number.isNaN(t)) return jsonError(400, "invalid_body", "since 要是 ISO 8601 時間")
      since = t
    }
    return json({ meals: await listMeals(since) })
  })
}

export function POST(req: Request) {
  return handle(async () => {
    if (!(await mealAuth(req))) return jsonError(401, "unauthorized", "授權失敗")
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const parsed = parseMeal(body.value, "create")
    if (!parsed.ok) return jsonError(parsed.error === "future_time" ? 400 : 400, parsed.error, parsed.detail)
    const meal = await createMeal(parsed.value)
    return json(meal, 201)
  })
}
