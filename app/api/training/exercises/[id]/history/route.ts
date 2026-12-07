import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError } from "@/lib/http"
import { getExerciseHistory } from "@/lib/lift-store"
import { isId } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { id } = await ctx.params
    if (!isId(id)) return jsonError(404, "not_found", "找不到這個動作")
    const history = await getExerciseHistory(id)
    if (!history) return jsonError(404, "not_found", "找不到這個動作")
    return json(history)
  })
}
