"use client"

import { useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { ApiError, api } from "@/lib/client"
import { KIND_LABEL, PART_LABEL, PARTS, KINDS, type BodyPart, type Catalog, type Intensity } from "@/lib/lift"

export function ExerciseEditor() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [part, setPart] = useState<BodyPart>("upper")
  const [kind, setKind] = useState<Intensity>("weight")

  useEffect(() => {
    api<Catalog>("/api/training/catalog")
      .then(setCatalog)
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setError(err instanceof ApiError ? err.detail : "動作清單讀不到")
      })
  }, [])

  async function save(path: string, init: RequestInit) {
    try {
      setCatalog(await api<Catalog>(path, init))
      setError(null)
      return true
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return false
      setError(err instanceof ApiError ? err.detail : "沒有寫入")
      return false
    }
  }

  return (
    <section className="gear-editor">
      <p className="section-label">動作清單</p>
      <p className="fine">訓練頁的下拉選單用這份清單。部位用來統計，類型決定這一格是重量還是其他。</p>
      {error && <p className="form-error">{error}</p>}
      {catalog && (
        <>
          {catalog.exercises.length === 0 && <p className="fine">目前是空的。</p>}
          {catalog.exercises.map((exercise) => (
            <ExerciseRow key={exercise.id} exercise={exercise} onSave={save} />
          ))}
          <div className="ex-add">
            <input
              value={name}
              placeholder="新動作名稱"
              aria-label="新動作名稱"
              onChange={(event) => setName(event.target.value)}
            />
            <div className="ex-meta">
              <select aria-label="新動作部位" value={part} onChange={(event) => setPart(event.target.value as BodyPart)}>
                {PARTS.map((item) => (
                  <option key={item} value={item}>
                    {PART_LABEL[item]}
                  </option>
                ))}
              </select>
              <select aria-label="新動作類型" value={kind} onChange={(event) => setKind(event.target.value as Intensity)}>
                {KINDS.map((item) => (
                  <option key={item} value={item}>
                    {KIND_LABEL[item]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="icon-act"
                aria-label="加入"
                title="加入"
                onClick={() => {
                  const trimmed = name.trim()
                  if (!trimmed) {
                    setError("請輸入動作名稱")
                    return
                  }
                  void api<{ catalog: Catalog } | { catalog: Catalog; id: string }>("/api/training/exercises", {
                    method: "POST",
                    body: JSON.stringify({ name: trimmed, part, kind }),
                  })
                    .then((saved) => {
                      setCatalog(saved.catalog)
                      setName("")
                      setError(null)
                    })
                    .catch((err: unknown) => {
                      if (err instanceof ApiError && err.status === 401) return
                      setError(err instanceof ApiError ? err.detail : "沒有加入")
                    })
                }}
              >
                <Plus size={18} strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

function ExerciseRow({
  exercise,
  onSave,
}: {
  exercise: Catalog["exercises"][number]
  onSave: (path: string, init: RequestInit) => Promise<boolean>
}) {
  const [confirm, setConfirm] = useState(false)

  function patch(next: { name: string; part: BodyPart; kind: Intensity }) {
    return onSave(`/api/training/exercises/${exercise.id}`, {
      method: "PATCH",
      body: JSON.stringify(next),
    })
  }

  return (
    <div className="ex-row">
      <input
        aria-label={`${exercise.name}的名稱`}
        defaultValue={exercise.name}
        onBlur={(event) => {
          const name = event.target.value.trim()
          if (!name || name === exercise.name) {
            event.target.value = exercise.name
            return
          }
          void patch({ name, part: exercise.part, kind: exercise.kind }).then((ok) => {
            if (!ok) event.target.value = exercise.name
          })
        }}
      />
      <div className="ex-meta">
        <select
          aria-label={`${exercise.name}的部位`}
          value={exercise.part}
          onChange={(event) => void patch({ name: exercise.name, part: event.target.value as BodyPart, kind: exercise.kind })}
        >
          {PARTS.map((item) => (
            <option key={item} value={item}>
              {PART_LABEL[item]}
            </option>
          ))}
        </select>
        <select
          aria-label={`${exercise.name}的類型`}
          value={exercise.kind}
          onChange={(event) => void patch({ name: exercise.name, part: exercise.part, kind: event.target.value as Intensity })}
        >
          {KINDS.map((item) => (
            <option key={item} value={item}>
              {KIND_LABEL[item]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={confirm ? "icon-act hot" : "icon-act"}
          aria-label={confirm ? "確定刪除" : "刪除"}
          title={confirm ? "再按一次刪除" : "刪除"}
          onClick={() => {
            if (!confirm) {
              setConfirm(true)
              return
            }
            void onSave(`/api/training/exercises/${exercise.id}`, { method: "DELETE" })
          }}
        >
          <Trash2 size={18} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}
