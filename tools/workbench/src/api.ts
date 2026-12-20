export async function api<T>(path: string, params?: Record<string, string>, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}` + (params ? `?${new URLSearchParams(params)}` : ""), {
    method: params ? "POST" : "GET",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result);
  return result;
}
