import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { getSettings, saveSettings } from "@/lib/store"
import { parseSettings } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET() {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    return json(await getSettings())
  })
}

export function PUT(req: Request) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const current = await getSettings()
    const parsed = parseSettings(body.value, current.coefficients)
    if (!parsed.ok) return jsonError(400, parsed.error, parsed.detail)
    return json(await saveSettings(parsed.value))
  })
}
