import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { isKind, isPart } from "@/lib/lift"
import { removeExercise, saveExercise, saveFavorite } from "@/lib/lift-store"
import { isId } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這個動作")
    const body = await readBody(req)
    if (!body.ok || !body.value || typeof body.value !== "object") return jsonError(400, "invalid_body", "請給 JSON 物件")
    const o = body.value as { name?: unknown; part?: unknown; kind?: unknown; favorite?: unknown }
    if (typeof o.favorite === "boolean" && o.name == null) {
      const saved = await saveFavorite(id, o.favorite)
      if (!saved.ok) return jsonError(404, "not_found", saved.detail)
      return json(saved.data)
    }
    if (typeof o.name !== "string" || !isPart(o.part) || !isKind(o.kind)) {
      return jsonError(400, "invalid_body", "請給名稱、部位和類型")
    }
    const saved = await saveExercise(id, o.name, o.part, o.kind)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data)
  })
}

export function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這個動作")
    const saved = await removeExercise(id)
    if (!saved.ok) return jsonError(404, "not_found", saved.detail)
    return json(saved.data)
  })
}
