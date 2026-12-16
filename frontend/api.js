// access-токен только в памяти, refresh — в HttpOnly-куке
export let token = null;
let pending = null;

export function refresh() {
  pending ??= request("POST", "/auth/refresh", undefined, false)
    .then(r => { token = r.access_token; })
    .finally(() => { pending = null; });
  return pending;
}
export async function request(method, path, body, retry = true) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch("/api/v1" + path, { method, headers, body: body && JSON.stringify(body) });
  if (res.status === 401 && retry && !path.startsWith("/auth/")) {
    await refresh();
    return request(method, path, body, false);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const error = new Error(data?.message || data?.detail?.[0]?.msg || (res.status === 429 ? "Слишком много запросов, подождите" : "Ошибка сервера " + res.status));
    error.code = data?.code;
    throw error;
  }
  if (data?.access_token) token = data.access_token;
  return data;
}
export const clearToken = () => { token = null; };
