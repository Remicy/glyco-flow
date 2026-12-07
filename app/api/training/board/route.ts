import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError } from "@/lib/http"
import { getBoard } from "@/lib/lift-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET(req: Request) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const day = new URL(req.url).searchParams.get("day") ?? undefined
    const board = await getBoard(day)
    if (!board.ok) return jsonError(400, "invalid_body", board.detail)
    return json(board.data)
  })
}
