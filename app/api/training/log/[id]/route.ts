import { mealAuth } from "@/lib/auth"
import { handle, json, jsonError } from "@/lib/http"
import { deleteAssistantEntry } from "@/lib/lift-store"
import { isId } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export function DELETE(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await mealAuth(req))) return jsonError(401, "unauthorized", "授權失敗")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這筆紀錄")
    const saved = await deleteAssistantEntry(id)
    if (!saved.ok) return jsonError(404, "not_found", saved.detail)
    return json(saved.data)
  })
}
