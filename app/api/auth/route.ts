import { attachSession, clearSessionCookie, endSession, sessionOk, startSession } from "@/lib/auth"
import { handle, json, jsonError, readBody } from "@/lib/http"
import { verifyPassword, changePassword } from "@/lib/store"
import { parsePasswordChange } from "@/lib/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET() {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    return json({ ok: true })
  })
}

export function POST(req: Request) {
  return handle(async () => {
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const password =
      body.value && typeof body.value === "object" && "password" in body.value
        ? (body.value as { password?: unknown }).password
        : undefined
    if (typeof password !== "string") return jsonError(400, "invalid_body", "密碼要是文字")
    if (!password) return jsonError(400, "invalid_body", "請輸入密碼")
    if (!(await verifyPassword(password))) return jsonError(401, "bad_password", "密碼不對")
    const token = await startSession()
    return attachSession(json({ ok: true }), token)
  })
}

export function DELETE() {
  return handle(async () => {
    await endSession()
    return clearSessionCookie(json({ ok: true }))
  })
}

export function PATCH(req: Request) {
  return handle(async () => {
    if (!(await sessionOk())) return jsonError(401, "unauthorized", "請先登入")
    const body = await readBody(req)
    if (!body.ok) return jsonError(400, "invalid_body", "JSON 格式不對")
    const parsed = parsePasswordChange(body.value)
    if (!parsed.ok) return jsonError(400, parsed.error, parsed.detail)
    const result = await changePassword(parsed.value.currentPassword, parsed.value.newPassword)
    if (result === "bad_password") return jsonError(401, "bad_password", "目前密碼不對")
    if (result === "weak_password") return jsonError(400, "weak_password", "新密碼至少 4 碼")
    const token = await startSession()
    return attachSession(json({ ok: true }), token)
  })
}
