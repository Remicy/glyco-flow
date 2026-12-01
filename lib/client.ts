export class ApiError extends Error {
  status: number
  code: string
  detail: string
  constructor(status: number, code: string, detail: string) {
    super(detail || code)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.detail = detail
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      ...init,
      cache: "no-store",
      headers: {
        accept: "application/json",
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...(init?.headers instanceof Headers
          ? Object.fromEntries(init.headers.entries())
          : Array.isArray(init?.headers)
            ? Object.fromEntries(init.headers)
            : init?.headers),
      },
    })
  } catch {
    throw new ApiError(0, "network", "連不上，請再試一次")
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; detail?: string }
  if (res.status === 401 && !path.startsWith("/api/auth")) {
    window.location.assign("/login")
    throw new ApiError(401, "unauthorized", "請先登入")
  }
  if (!res.ok) {
    throw new ApiError(res.status, data.error || "server_error", data.detail || "沒有成功，請再試一次")
  }
  return data as T
}
