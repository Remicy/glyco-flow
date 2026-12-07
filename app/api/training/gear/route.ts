import { sessionOk } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { changeGear, getGear } from "@/lib/lift-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function kindOf(value: unknown): "bars" | "plates" | null {
  if (value === "bar") return "bars"
  if (value === "plate") return "plates"
  return null
}

async function gate(): Promise<Response | null> {
  if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
  return null
}

export function GET() {
  return handle(async () => {
    const denied = await gate()
    if (denied) return denied
    return json(await getGear())
  })
}

export function POST(req: Request) {
  return handle(async () => {
    const denied = await gate()
    if (denied) return denied
    const body = await readBody(req)
    if (!body.ok || !body.value || typeof body.value !== "object") return jsonError(400, "invalid_body", "請給 JSON 物件")
    const o = body.value as { kind?: unknown; kg?: unknown }
    const kind = kindOf(o.kind)
    if (!kind || typeof o.kg !== "number") return jsonError(400, "invalid_body", "請給種類和重量")
    const saved = await changeGear(kind, "add", o.kg)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data)
  })
}

export function PATCH(req: Request) {
  return handle(async () => {
    const denied = await gate()
    if (denied) return denied
    const body = await readBody(req)
    if (!body.ok || !body.value || typeof body.value !== "object") return jsonError(400, "invalid_body", "請給 JSON 物件")
    const o = body.value as { kind?: unknown; id?: unknown; kg?: unknown }
    const kind = kindOf(o.kind)
    if (!kind || typeof o.id !== "string" || typeof o.kg !== "number") {
      return jsonError(400, "invalid_body", "請給種類、編號和重量")
    }
    const saved = await changeGear(kind, "update", o.kg, o.id)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data)
  })
}

export function DELETE(req: Request) {
  return handle(async () => {
    const denied = await gate()
    if (denied) return denied
    const url = new URL(req.url)
    const kind = kindOf(url.searchParams.get("kind"))
    const id = url.searchParams.get("id")
    if (!kind || !id) return jsonError(400, "invalid_body", "請給種類和編號")
    const saved = await changeGear(kind, "delete", 0, id)
    if (!saved.ok) return jsonError(400, "invalid_body", saved.detail)
    return json(saved.data)
  })
}
