const PREFIX = "sankey-yoy.";
const TOKEN = PREFIX + "token";
const STATE = PREFIX + "state";
export type Token = { accessToken: string; expiresAt: number };
export function clearSession() {
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
}
export function readToken(): Token | null {
  try {
    const token = JSON.parse(sessionStorage.getItem(TOKEN) || "null");
    if (
      typeof token?.accessToken === "string" &&
      token.accessToken &&
      Number.isFinite(token.expiresAt) &&
      token.expiresAt > Date.now() + 30000
    )
      return token;
  } catch {
    /* Invalid session records require reconnection. */
  }
  sessionStorage.removeItem(TOKEN);
  return null;
}
export function authorize(clientId: string) {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  sessionStorage.setItem(
    STATE,
    JSON.stringify({ value: state, created: Date.now() }),
  );
  const url = new URL("https://app.ynab.com/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: location.origin + "/",
    response_type: "token",
    scope: "read-only",
    state,
  }).toString();
  location.assign(url);
}
export function captureCallback(): string | null {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("access_token") && !params.has("error")) return null;
  history.replaceState(null, "", location.pathname);
  let expected;
  try {
    expected = JSON.parse(sessionStorage.getItem(STATE) || "null");
  } catch {
    expected = null;
  }
  sessionStorage.removeItem(STATE);
  if (
    !expected?.value ||
    expected.value !== params.get("state") ||
    Date.now() - expected.created > 600000
  )
    return "This connection request expired or could not be verified. Connect again.";
  if (params.has("error"))
    return "YNAB access was not granted. You can connect again when ready.";
  const accessToken = params.get("access_token"),
    seconds = Number(params.get("expires_in"));
  if (
    !accessToken ||
    params.get("token_type")?.toLowerCase() !== "bearer" ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    seconds > 7200
  )
    return "YNAB returned an invalid session. Connect again.";
  sessionStorage.setItem(
    TOKEN,
    JSON.stringify({ accessToken, expiresAt: Date.now() + seconds * 1000 }),
  );
  return null;
}
