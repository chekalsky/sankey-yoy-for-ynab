export class ApiError extends Error {
  constructor(public status: number) {
    super(
      status === 429
        ? "YNAB request limit reached. Wait for the rolling hourly limit, then resume."
        : status === 401
          ? "Your YNAB connection expired. Reconnect to continue."
          : "YNAB could not complete this request. Retry to load missing months.",
    );
  }
}
export async function get<T>(
  path: string,
  token: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch("https://api.ynab.com/v1" + path, {
    signal,
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new ApiError(response.status);
  const body = await response.json();
  if (!body?.data || typeof body.data !== "object")
    throw new Error("YNAB returned an invalid response.");
  return body.data as T;
}
export async function loadMonths<T>(
  ids: string[],
  cache: Map<string, T>,
  fetchMonth: (id: string) => Promise<T>,
  progress: () => void,
  signal: AbortSignal,
) {
  const missing = ids.filter((id) => !cache.has(id));
  let next = 0;
  let failure: unknown;
  async function worker() {
    while (next < missing.length && !failure && !signal.aborted) {
      const id = missing[next++];
      try {
        const month = await fetchMonth(id);
        if (signal.aborted) return;
        cache.set(id, month);
        progress();
      } catch (error) {
        failure = error;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (failure) throw failure;
}
