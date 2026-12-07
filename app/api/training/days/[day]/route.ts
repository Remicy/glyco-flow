import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError } from "@/lib/http"
import { getTrainingDay } from "@/lib/lift-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ day: string }> }

export function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { day } = await ctx.params
    const result = await getTrainingDay(day)
    if (!result.ok) return jsonError(400, "invalid_body", result.detail)
    return json(result.data)
  })
}
