import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { isKind, isPart } from "@/lib/lift"
import { createExercise } from "@/lib/lift-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function POST(req: Request) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const body = await readBody(req)
    if (!body.ok || !body.value || typeof body.value !== "object") return jsonError(400, "invalid_body", "請給 JSON 物件")
    const o = body.value as { name?: unknown; part?: unknown; kind?: unknown }
    if (typeof o.name !== "string" || !isPart(o.part) || !isKind(o.kind)) {
      return jsonError(400, "invalid_body", "請給名稱、部位和類型")
    }
    const saved = await createExercise(o.name, o.part, o.kind)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data)
  })
}
