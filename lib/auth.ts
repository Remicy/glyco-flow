import { createHash, timingSafeEqual } from "crypto"
import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { createSession, deleteSession, sessionValid } from "./store"

const COOKIE = "glyco_session"
const MAX_AGE = 60 * 60 * 24 * 30

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  }
}

export async function currentToken(): Promise<string | null> {
  const jar = await cookies()
  return jar.get(COOKIE)?.value ?? null
}

export function attachSession(res: NextResponse, token: string) {
  res.cookies.set(COOKIE, token, cookieOptions(MAX_AGE))
  return res
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(COOKIE, "", cookieOptions(0))
  return res
}

export async function sessionOk(): Promise<boolean> {
  const token = await currentToken()
  if (!token) return false
  return sessionValid(token)
}

export async function startSession(): Promise<string> {
  return createSession()
}

export async function endSession() {
  const token = await currentToken()
  if (token) await deleteSession(token)
}

function safeEqual(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest()
  const right = createHash("sha256").update(b).digest()
  return timingSafeEqual(left, right)
}

export function bearerOk(req: Request): boolean {
  const key = process.env.MEAL_API_KEY
  if (!key) return false
  const header = req.headers.get("authorization")
  if (!header) return false
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header)
  if (!match) return false
  return safeEqual(match[1], key)
}

/** Meal routes accept a bearer key. With no Authorization header, the website cookie is enough. */
export async function mealAuth(req: Request): Promise<boolean> {
  if (req.headers.get("authorization")) return bearerOk(req)
  return sessionOk()
}
