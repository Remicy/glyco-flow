import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError } from "@/lib/http"
import { removeTrainingBlock } from "@/lib/lift-store"
import { isId } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export function DELETE(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這個動作")
    const day = new URL(req.url).searchParams.get("day")
    if (!day) return jsonError(400, "invalid_body", "請給日期")
    const result = await removeTrainingBlock(id, day)
    if (!result.ok) return jsonError(404, "not_found", result.detail)
    return json(result.data)
  })
}
