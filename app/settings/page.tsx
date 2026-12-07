"use client"

import { Settings } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { ExerciseEditor } from "@/components/exercise-editor"
import { GearEditor } from "@/components/gear-editor"
import { PageHeader } from "@/components/page-header"
import { TabBar } from "@/components/tab-bar"
import { ApiError, api } from "@/lib/client"
import { COEFFICIENT_FIELDS, DEFAULT_COEFFICIENTS, mergeCoefficients } from "@/lib/defaults"
import type { Coefficients, PublicSettings } from "@/lib/types"

function numToInput(n: number): string {
  if (!Number.isFinite(n)) return ""
  const text = String(n)
  if (!/[eE]/.test(text)) return text
  return String(Number(n.toPrecision(12)))
}

function pctToInput(fraction: number): string {
  return String(Math.round(fraction * 1000) / 10)
}

function parseNum(raw: string): number | null {
  const text = raw.trim()
  if (!text) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

function coeffState(c: Coefficients): Record<string, string> {
  const out: Record<string, string> = {}
  for (const field of COEFFICIENT_FIELDS) out[field.key] = numToInput(c[field.key])
  return out
}

export default function SettingsPage() {
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load")
  const [weight, setWeight] = useState("70")
  const [muscle, setMuscle] = useState("30")
  const [upper, setUpper] = useState("40")
  const [lower, setLower] = useState("60")
  const [coeffs, setCoeffs] = useState<Record<string, string>>(() => coeffState(DEFAULT_COEFFICIENTS))
  const [showBasal, setShowBasal] = useState(true)
  const [currentPw, setCurrentPw] = useState("")
  const [newPw, setNewPw] = useState("")
  const [againPw, setAgainPw] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<PublicSettings>("/api/settings")
      .then((settings) => {
        setWeight(numToInput(settings.bodyWeightKg))
        setMuscle(numToInput(settings.skeletalMuscleKg))
        setUpper(pctToInput(settings.upperSplit))
        setLower(pctToInput(settings.lowerSplit))
        setCoeffs(coeffState(settings.coefficients))
        setShowBasal(settings.showBasalRows !== false)
        setPhase("ready")
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setPhase("error")
      })
  }, [])

  function syncUpper(raw: string) {
    setUpper(raw)
    const n = Number(raw)
    if (raw.trim() && Number.isFinite(n) && n >= 0 && n <= 100) setLower(String(Math.round((100 - n) * 10) / 10))
  }

  function syncLower(raw: string) {
    setLower(raw)
    const n = Number(raw)
    if (raw.trim() && Number.isFinite(n) && n >= 0 && n <= 100) setUpper(String(Math.round((100 - n) * 10) / 10))
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setOk(null)
    const bodyWeightKg = parseNum(weight)
    const skeletalMuscleKg = parseNum(muscle)
    const upperPct = parseNum(upper)
    const lowerPct = parseNum(lower)
    if (bodyWeightKg === null || bodyWeightKg <= 0 || bodyWeightKg > 500) {
      setError("體重要大於 0，而且不超過 500")
      return
    }
    if (skeletalMuscleKg === null || skeletalMuscleKg <= 0 || skeletalMuscleKg > 200) {
      setError("骨骼肌量要大於 0，而且不超過 200")
      return
    }
    if (upperPct === null || lowerPct === null) {
      setError("請填上下半身比例")
      return
    }
    if (Math.abs(upperPct + lowerPct - 100) > 0.2) {
      setError("上下半身要合計 100%")
      return
    }
    const coefficients = { ...DEFAULT_COEFFICIENTS }
    for (const field of COEFFICIENT_FIELDS) {
      const n = parseNum(coeffs[field.key] ?? "")
      if (n === null) {
        setError(`「${field.label}」要是數字`)
        return
      }
      if (
        n < field.min ||
        n > field.max ||
        (field.aboveZero && !(n > 0)) ||
        (field.integer && !Number.isInteger(n))
      ) {
        setError(`「${field.label}」不在允許範圍`)
        return
      }
      coefficients[field.key] = n
    }
    const changing = Boolean(currentPw || newPw || againPw)
    if (changing) {
      if (!currentPw) {
        setError("請輸入目前密碼")
        return
      }
      if (newPw.length < 4) {
        setError("新密碼至少 4 碼")
        return
      }
      if (newPw !== againPw) {
        setError("兩次新密碼不一樣")
        return
      }
    }
    setBusy(true)
    let passwordDone = false
    try {
      if (changing) {
        await api("/api/auth", {
          method: "PATCH",
          body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
        })
        passwordDone = true
        setCurrentPw("")
        setNewPw("")
        setAgainPw("")
      }
      const saved = await api<PublicSettings>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          bodyWeightKg,
          skeletalMuscleKg,
          upperSplit: upperPct / 100,
          lowerSplit: lowerPct / 100,
          showBasalRows: showBasal,
          coefficients,
        }),
      })
      setWeight(numToInput(saved.bodyWeightKg))
      setMuscle(numToInput(saved.skeletalMuscleKg))
      setUpper(pctToInput(saved.upperSplit))
      setLower(pctToInput(saved.lowerSplit))
      setCoeffs(coeffState(saved.coefficients))
      setShowBasal(saved.showBasalRows !== false)
      setOk("已儲存")
    } catch (err) {
      const detail = err instanceof ApiError ? err.detail : "連不上，請再試一次"
      setError(passwordDone ? `密碼已更新，但其他設定沒寫入。${detail}` : detail)
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    try {
      await api("/api/auth", { method: "DELETE" })
    } catch {
      /* still leave the page */
    }
    window.location.assign("/login")
  }

  return (
    <div className="page with-tabs">
      <PageHeader title="設定" icon={<Settings className="mark" strokeWidth={2} aria-hidden />} />
      <main className="col stack">
        {phase === "load" && <p className="fine">載入中…</p>}
        {phase === "error" && (
          <div className="empty">
            <p>讀取失敗</p>
            <button type="button" className="btn solid" onClick={() => window.location.reload()}>
              再試一次
            </button>
          </div>
        )}
        {phase === "ready" && (
          <>
            <p className="lead">這些數字決定肝糖和肌糖的水桶有多大。</p>
            <form onSubmit={onSubmit}>
              {error && <p className="form-error">{error}</p>}
              {ok && <p className="ok-line">{ok}</p>}
              <label className="field">
                體重（kg）
                <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
              </label>
              <label className="field">
                骨骼肌量（kg）
                <input inputMode="decimal" value={muscle} onChange={(e) => setMuscle(e.target.value)} />
              </label>
              <p className="section-label">肌糖分配</p>
              <div className="split-grid">
                <label className="field">
                  上半身（%）
                  <input inputMode="decimal" value={upper} onChange={(e) => syncUpper(e.target.value)} />
                </label>
                <label className="field">
                  下半身（%）
                  <input inputMode="decimal" value={lower} onChange={(e) => syncLower(e.target.value)} />
                </label>
              </div>
              <p className="fine">全身動作算在下半身。兩邊會維持合計 100%。</p>
              <label className="check">
                <input type="checkbox" checked={showBasal} onChange={(e) => setShowBasal(e.target.checked)} />
                在紀錄顯示基礎消耗
              </label>
              <p className="section-label">密碼</p>
              <p className="fine">留白就不會改密碼。更改後，其他已登入的裝置會被登出。</p>
              <label className="field">
                目前密碼
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                />
              </label>
              <label className="field">
                新密碼
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                />
              </label>
              <label className="field">
                再輸入一次
                <input
                  type="password"
                  autoComplete="new-password"
                  value={againPw}
                  onChange={(e) => setAgainPw(e.target.value)}
                />
              </label>
              <details className="advanced">
                <summary>進階</summary>
                <p className="fine">比例用 0 到 1，不是百分比。0.2 就是 20%。</p>
                {COEFFICIENT_FIELDS.map((field) => (
                  <label className="field" key={field.key}>
                    {field.label}
                    <input
                      inputMode="decimal"
                      value={coeffs[field.key] ?? ""}
                      onChange={(e) => setCoeffs((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    />
                    {field.hint && <span className="hint-line">{field.hint}</span>}
                  </label>
                ))}
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setCoeffs(coeffState(mergeCoefficients({})))}
                >
                  恢復預設係數
                </button>
              </details>
              <button type="submit" className="btn solid save" disabled={busy}>
                {busy ? "儲存中…" : "儲存"}
              </button>
            </form>
            <ExerciseEditor />
            <GearEditor />
            <button type="button" className="btn ghost logout" onClick={() => void logout()}>
              登出
            </button>
          </>
        )}
      </main>
      <TabBar />
    </div>
  )
}
