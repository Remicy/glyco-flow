import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError } from "@/lib/http"
import { removeDay } from "@/lib/lift-store"
import { isDayKey } from "@/lib/lift"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ day: string }> }

export function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { day } = await ctx.params
    if (!isDayKey(day)) return jsonError(400, "invalid_body", "日期不對")
    const removed = await removeDay(day)
    if (!removed.ok) return jsonError(removed.detail === "找不到這一天" ? 404 : 400, removed.detail === "找不到這一天" ? "not_found" : "invalid_body", removed.detail)
    return json(removed.data)
  })
}
