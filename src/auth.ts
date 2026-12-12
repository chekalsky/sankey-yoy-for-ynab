import { clearAppStorage, tabStorage } from "./browser-storage";

const PREFIX = "sankey-yoy.";
const TOKEN = PREFIX + "token";
const STATE = PREFIX + "state";
export const PRIVACY_VERSION = "2026-12-12-tab-cache";
export type Token = {
  accessToken: string;
  expiresAt: number;
  privacyVersion?: string;
};
export const clearSession = clearAppStorage;
export const acceptsPrivacy = (token: Token) =>
  token.privacyVersion === PRIVACY_VERSION;

export function acceptPrivacy(token: Token): Token {
  const accepted = { ...token, privacyVersion: PRIVACY_VERSION };
  try {
    tabStorage()?.setItem(TOKEN, JSON.stringify(accepted));
  } catch {
    // Consent still applies in memory; blocked writes are retried next session.
  }
  return accepted;
}

export function readToken(): Token | null {
  try {
    const token = JSON.parse(tabStorage()?.getItem(TOKEN) || "null");
    if (
      typeof token?.accessToken === "string" &&
      token.accessToken &&
      Number.isFinite(token.expiresAt) &&
      token.expiresAt > Date.now() + 30000 &&
      token.expiresAt <= Date.now() + 7200000
    )
      return token;
  } catch {
    /* Invalid or blocked storage requires reconnection. */
  }
  clearSession();
  return null;
}
export function authorize(clientId: string) {
  const storage = tabStorage();
  if (!storage)
    throw new Error("Browser session storage is required to connect securely.");
  const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  storage.setItem(
    STATE,
    JSON.stringify({
      value: state,
      created: Date.now(),
      privacyVersion: PRIVACY_VERSION,
    }),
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
  const storage = tabStorage();
  let expected;
  try {
    expected = JSON.parse(storage?.getItem(STATE) || "null");
    storage?.removeItem(STATE);
  } catch {
    return "Browser session storage is unavailable. Enable it for this site and connect again.";
  }
  const age = Date.now() - expected?.created;
  if (
    !expected?.value ||
    expected.value !== params.get("state") ||
    !Number.isFinite(age) ||
    age < 0 ||
    age > 600000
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
  try {
    if (!storage) throw new Error("Unavailable storage");
    storage.setItem(
      TOKEN,
      JSON.stringify({
        accessToken,
        expiresAt: Date.now() + seconds * 1000,
        privacyVersion: expected.privacyVersion,
      }),
    );
  } catch {
    return "This browser could not save the connection. Enable session storage for this site and connect again.";
  }
  return null;
}
