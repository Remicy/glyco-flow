import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { readSetInput, removeTrainingSet, saveTrainingSet } from "@/lib/lift-store"
import { isId } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

function dayOf(req: Request): string | null {
  return new URL(req.url).searchParams.get("day")
}

export function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這一組")
    const day = dayOf(req)
    if (!day) return jsonError(400, "invalid_body", "請給日期")
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const parsed = readSetInput(body.value)
    if (!parsed.ok) return jsonError(400, "invalid_body", parsed.detail)
    const result = await saveTrainingSet(id, day, parsed.data)
    if (!result.ok) return jsonError(400, "invalid_body", result.detail)
    return json(result.data)
  })
}

export function DELETE(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這一組")
    const day = dayOf(req)
    if (!day) return jsonError(400, "invalid_body", "請給日期")
    const result = await removeTrainingSet(id, day)
    if (!result.ok) return jsonError(404, "not_found", result.detail)
    return json(result.data)
  })
}
