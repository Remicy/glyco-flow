import { mealAuth } from "@/lib/auth"
import { handle, json, jsonError } from "@/lib/http"
import { listAssistantExercises } from "@/lib/lift-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET(req: Request) {
  return handle(async () => {
    if (!(await mealAuth(req))) return jsonError(401, "unauthorized", "授權失敗")
    return json({ exercises: await listAssistantExercises() })
  })
}
