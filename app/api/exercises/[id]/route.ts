import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { deleteExercise, updateExercise } from "@/lib/store"
import { isId, parseExercise } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這筆紀錄")
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const parsed = parseExercise(body.value, "replace")
    if (!parsed.ok) return jsonError(400, parsed.error, parsed.detail)
    const exercise = await updateExercise(id, parsed.value)
    if (!exercise) return jsonError(404, "not_found", "找不到這筆紀錄")
    return json(exercise)
  })
}

export function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這筆紀錄")
    const ok = await deleteExercise(id)
    if (!ok) return jsonError(404, "not_found", "找不到這筆紀錄")
    return json({ ok: true })
  })
}
