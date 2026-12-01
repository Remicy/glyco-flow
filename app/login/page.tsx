"use client"

import { useEffect, useState, type FormEvent } from "react"
import { Mark } from "@/components/icons"
import { ApiError, api } from "@/lib/client"

export default function LoginPage() {
  const [phase, setPhase] = useState<"check" | "form">("check")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api("/api/auth")
      .then(() => {
        window.location.replace("/")
      })
      .catch(() => setPhase("form"))
  }, [])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!password) {
      setError("請輸入密碼")
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api("/api/auth", { method: "POST", body: JSON.stringify({ password }) })
      window.location.assign("/")
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "連不上，請再試一次")
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <div className="login-card">
        <Mark size={42} />
        <h1>糖原監視器</h1>
        <p className="lead">看肝糖和肌糖還剩多少。</p>
        {phase === "check" ? (
          <p className="fine">載入中…</p>
        ) : (
          <form onSubmit={onSubmit}>
            {error && <p className="form-error">{error}</p>}
            <label className="field">
              密碼
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
              />
            </label>
            <button type="submit" className="btn solid" disabled={busy}>
              {busy ? "進入中…" : "進入"}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
