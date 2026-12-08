import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { removeEntry, saveEntry } from "@/lib/lift-store"
import { isId } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這筆紀錄")
    const body = await readBody(req)
    if (!body.ok || !body.value || typeof body.value !== "object") return jsonError(400, "invalid_body", "請給 JSON 物件")
    const payload = body.value as { sets?: unknown; day?: unknown }
    if (payload.day != null && typeof payload.day !== "string") return jsonError(400, "invalid_body", "日期不對")
    const day = new URL(req.url).searchParams.get("day") ?? undefined
    const saved = await saveEntry(id, payload.sets, day, typeof payload.day === "string" ? payload.day : undefined)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data)
  })
}

export function DELETE(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這筆紀錄")
    const day = new URL(req.url).searchParams.get("day") ?? undefined
    const saved = await removeEntry(id, day)
    if (!saved.ok) return jsonError(saved.detail === "找不到這筆紀錄" ? 404 : 400, saved.detail === "找不到這筆紀錄" ? "not_found" : "invalid_body", saved.detail)
    return json(saved.data)
  })
}
