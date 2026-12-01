import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { createExercise, listExercises } from "@/lib/store"
import { parseExercise } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET() {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    return json({ exercises: await listExercises() })
  })
}

export function POST(req: Request) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const parsed = parseExercise(body.value, "create")
    if (!parsed.ok) return jsonError(400, parsed.error, parsed.detail)
    const exercise = await createExercise(parsed.value)
    return json(exercise, 201)
  })
}
