type ErrorDetails = { code: string; message: string; fields?: Record<string, string>; requestId?: string };

export class RequestError extends Error {
  constructor(public readonly details: ErrorDetails, public readonly status = 0) {
    super(details.message);
  }
}

export async function request<T>(path: `/api/${string}`, options: RequestInit & { timeout?: number } = {}): Promise<T> {
  const { timeout = 5000, signal, ...init } = options;
  const deadline = AbortSignal.timeout(timeout);
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    const response = await fetch(path, { ...init, signal: combined, cache: "no-store" });
    if (response.status === 204 || response.status === 205) return undefined as T;
    const body = await response.text();
    if (!body && response.ok) return undefined as T;

    const json = /(?:\/|\+)json(?:;|$)/i.test(response.headers.get("content-type") ?? "");
    if (json && body) {
      let data: unknown;
      try {
        data = JSON.parse(body);
      } catch {
        throw new RequestError({ code: "INVALID_RESPONSE", message: "응답 형식을 확인할 수 없습니다." }, response.status);
      }
      if (response.ok) return data as T;
      const error = (data as { error?: ErrorDetails } | null)?.error;
      if (typeof error?.code === "string" && typeof error.message === "string") {
        if (response.status === 401 && path !== "/api/auth/me" && error.code === "AUTH_REQUIRED") {
          window.dispatchEvent(new Event("starter:sessionExpired"));
        }
        throw new RequestError(error, response.status);
      }
    }

    throw new RequestError({
      code: "INVALID_RESPONSE",
      message: response.ok ? "응답 형식을 확인할 수 없습니다." : "서버가 요청을 처리하지 못했습니다.",
    }, response.status);
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (deadline.aborted) throw new RequestError({ code: "TIMEOUT", message: "응답 시간이 초과되었습니다." });
    if (error instanceof RequestError) throw error;
    throw new RequestError({ code: "NETWORK", message: "서버에 연결할 수 없습니다." });
  }
}
