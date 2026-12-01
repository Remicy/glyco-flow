import { mealAuth } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { deleteMeal, updateMeal } from "@/lib/store"
import { isId, parseMeal } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await mealAuth(req))) return jsonError(401, "unauthorized", "授權失敗")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這筆紀錄")
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const parsed = parseMeal(body.value, "replace")
    if (!parsed.ok) return jsonError(400, parsed.error, parsed.detail)
    const meal = await updateMeal(id, parsed.value)
    if (!meal) return jsonError(404, "not_found", "找不到這筆紀錄")
    return json(meal)
  })
}

export function DELETE(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await mealAuth(req))) return jsonError(401, "unauthorized", "授權失敗")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這筆紀錄")
    const ok = await deleteMeal(id)
    if (!ok) return jsonError(404, "not_found", "找不到這筆紀錄")
    return json({ ok: true })
  })
}
