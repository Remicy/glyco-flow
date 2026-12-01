import { NextResponse } from "next/server"

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  })
}

export function jsonError(status: number, error: string, detail: string) {
  return json({ error, detail }, status)
}

export async function readBody(req: Request): Promise<{ ok: true; value: unknown } | { ok: false }> {
  const text = await req.text()
  if (!text.trim()) return { ok: true, value: null }
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false }
  }
}

export function handle(fn: () => Promise<Response>): Promise<Response> {
  return fn().catch((err: unknown) => {
    console.error("[glyco]", err)
    return jsonError(500, "server_error", "伺服器出錯，請稍後再試")
  })
}
