import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { createTrainingBlock } from "@/lib/lift-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ day: string }> }

export function POST(req: Request, ctx: Ctx) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const { day } = await ctx.params
    const body = await readBody(req)
    if (!body.ok || !body.value || typeof body.value !== "object") return jsonError(400, "invalid_body", "請給 JSON 物件")
    const name = (body.value as { name?: unknown }).name
    if (typeof name !== "string") return jsonError(400, "invalid_body", "請輸入動作名稱")
    const result = await createTrainingBlock(day, name)
    if (!result.ok) return jsonError(400, "invalid_body", result.detail)
    return json(result.data)
  })
}
