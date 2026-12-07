import { mealAuth } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { importAssistantLog, readAssistantLog } from "@/lib/lift-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET(req: Request) {
  return handle(async () => {
    if (!(await mealAuth(req))) return jsonError(401, "unauthorized", "授權失敗")
    const url = new URL(req.url)
    const from = url.searchParams.get("from") ?? ""
    const to = url.searchParams.get("to") ?? ""
    const saved = await readAssistantLog(from, to)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data)
  })
}

export function POST(req: Request) {
  return handle(async () => {
    if (!(await mealAuth(req))) return jsonError(401, "unauthorized", "授權失敗")
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const saved = await importAssistantLog(body.value)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data, 201)
  })
}
