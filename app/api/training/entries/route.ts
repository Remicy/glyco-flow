import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { createEntry } from "@/lib/lift-store"
import { isId } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function POST(req: Request) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const body = await readBody(req)
    if (!body.ok || !body.value || typeof body.value !== "object") return jsonError(400, "invalid_body", "請給 JSON 物件")
    const o = body.value as { exerciseId?: unknown; sets?: unknown; day?: unknown }
    if (typeof o.exerciseId !== "string" || !isId(o.exerciseId)) return jsonError(400, "invalid_body", "請選擇動作")
    if (o.day != null && typeof o.day !== "string") return jsonError(400, "invalid_body", "日期不對")
    const saved = await createEntry(o.exerciseId, o.sets, typeof o.day === "string" ? o.day : undefined)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data)
  })
}
