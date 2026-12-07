"use client"

import { useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { ApiError, api } from "@/lib/client"

type GearItem = { id: string; kg: number }
type Gear = { bars: GearItem[]; plates: GearItem[] }

export function GearEditor() {
  const [gear, setGear] = useState<Gear | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<Gear>("/api/training/gear")
      .then(setGear)
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setError(err instanceof ApiError ? err.detail : "槓片清單讀不到")
      })
  }, [])

  return (
    <section className="gear-editor">
      <p className="section-label">空槓與槓片</p>
      <p className="fine">訓練的詳細記錄會用這裡的清單。預設空槓 7、15、20，槓片 1.1、2.3、4.6、5、10、11.3。</p>
      {error && <p className="form-error">{error}</p>}
      {gear && (
        <>
          <GearList title="空槓（kg）" kind="bar" items={gear.bars} onChange={setGear} onError={setError} />
          <GearList title="槓片（kg）" kind="plate" items={gear.plates} onChange={setGear} onError={setError} />
        </>
      )}
    </section>
  )
}

function GearList({
  title,
  kind,
  items,
  onChange,
  onError,
}: {
  title: string
  kind: "bar" | "plate"
  items: GearItem[]
  onChange: (gear: Gear) => void
  onError: (message: string | null) => void
}) {
  const [draft, setDraft] = useState("")
  const [confirm, setConfirm] = useState<string | null>(null)

  async function save(path: string, init: RequestInit) {
    try {
      onChange(await api<Gear>(path, init))
      onError(null)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      onError(err instanceof ApiError ? err.detail : "沒有寫入")
    }
  }

  return (
    <div className="gear-list">
      <p className="gear-title">{title}</p>
      {items.length === 0 && <p className="fine">目前是空的。</p>}
      {items.map((item) => (
        <div className="gear-row" key={item.id}>
          <input
            inputMode="decimal"
            aria-label={title}
            defaultValue={String(item.kg)}
            onBlur={(event) => {
              const kg = Number(event.target.value.trim())
              if (!event.target.value.trim() || !Number.isFinite(kg)) {
                event.target.value = String(item.kg)
                onError("重量要是數字")
                return
              }
              if (kg === item.kg) return
              void save("/api/training/gear", {
                method: "PATCH",
                body: JSON.stringify({ kind, id: item.id, kg }),
              })
            }}
          />
          <button
            type="button"
            className={confirm === item.id ? "icon-act hot" : "icon-act"}
            aria-label={confirm === item.id ? "確定刪除" : "刪除"}
            title={confirm === item.id ? "再按一次刪除" : "刪除"}
            onClick={() => {
              if (confirm !== item.id) {
                setConfirm(item.id)
                return
              }
              setConfirm(null)
              void save(`/api/training/gear?kind=${kind}&id=${item.id}`, { method: "DELETE" })
            }}
          >
            <Trash2 size={18} strokeWidth={1.8} />
          </button>
        </div>
      ))}
      <div className="gear-row">
        <input
          inputMode="decimal"
          aria-label={`新增${title}`}
          placeholder="新增"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="button"
          className="icon-act"
          aria-label="加入"
          title="加入"
          onClick={() => {
            const kg = Number(draft.trim())
            if (!draft.trim() || !Number.isFinite(kg)) {
              onError("重量要是數字")
              return
            }
            setDraft("")
            void save("/api/training/gear", { method: "POST", body: JSON.stringify({ kind, kg }) })
          }}
        >
          <Plus size={18} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}
