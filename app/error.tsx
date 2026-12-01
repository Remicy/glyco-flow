"use client"

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="login">
      <div className="login-card">
        <h1>畫面出錯了</h1>
        <p className="lead">這頁沒有順利畫出來。</p>
        <button type="button" className="btn solid" onClick={reset}>
          再試一次
        </button>
      </div>
    </main>
  )
}
