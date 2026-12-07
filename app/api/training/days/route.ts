import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError } from "@/lib/http"
import { getTrainingHistory } from "@/lib/lift-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET() {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    return json(await getTrainingHistory())
  })
}
