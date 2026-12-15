#!/usr/bin/env node
/**
 * ubill MCP server, remote mode (Streamable HTTP) for Claude and ChatGPT custom connectors.
 *
 * Each user connects with their own ubill API key, in one of two ways:
 *   1. OAuth (Claude "OAuth" and ChatGPT): the server is its own small OAuth 2.1
 *      authorization server. The user pastes their ubill key into a sign-in page
 *      that this server shows. Tokens are AES-256-GCM encrypted blobs that carry the
 *      key, so there's no database. Dynamic client registration and PKCE are
 *      supported, and so are refresh tokens.
 *   2. API key (Claude "API key" sign-in): send `Authorization: Bearer <ubill key>`.
 *
 * Env:
 *   PUBLIC_URL       (required) public https origin, e.g. https://ubill-mcp.example.com
 *   TOKEN_SECRET     (required) 32+ random chars; it encrypts the tokens. Changing it signs everyone out.
 *   PORT             (optional) default 3000
 *   UBILL_BASE_URL   (optional) default https://api.ubill.dev
 *   UBILL_READ_ONLY  (optional) "true" hides write tools for everyone
 *   ALLOW_RAW_KEYS   (optional) "false" turns off sign-in mode 2
 */
import crypto from "node:crypto";
import path from "node:path";
import express, { type Request, type Response, type NextFunction } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import type { OAuthServerProvider, AuthorizationParams } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import type { OAuthClientInformationFull, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { InvalidGrantError, InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { UbillClient, UbillError } from "./client.js";
import { createUbillServer } from "./tools.js";
import { landingPage } from "./landing.js";

// ---------------------------------------------------------------- config

// On Vercel, fall back to the project's production domain if PUBLIC_URL isn't set.
const PUBLIC_URL = (
  process.env.PUBLIC_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")
).replace(/\/$/, "");
const TOKEN_SECRET = process.env.TOKEN_SECRET ?? "";
// Missing settings don't crash the server: every request gets a page that says what to fix.
const CONFIG_ERRORS: string[] = [];
if (!PUBLIC_URL) CONFIG_ERRORS.push("PUBLIC_URL is not set (on Vercel it falls back to the production domain, so this usually means the project has no production deployment yet).");
if (!TOKEN_SECRET) CONFIG_ERRORS.push("TOKEN_SECRET is not set. Add it in the project's environment variables (value: openssl rand -base64 48), then redeploy.");
else if (TOKEN_SECRET.length < 32) CONFIG_ERRORS.push(`TOKEN_SECRET is too short (${TOKEN_SECRET.length} characters, needs 32 or more).`);
if (CONFIG_ERRORS.length) console.error("ubill MCP config error:\n- " + CONFIG_ERRORS.join("\n- "));
const PORT = Number(process.env.PORT ?? 3000);
const BASE = process.env.UBILL_BASE_URL || undefined;
const READ_ONLY = /^(1|true|yes)$/i.test(process.env.UBILL_READ_ONLY ?? "");
const ALLOW_RAW_KEYS = !/^(0|false|no)$/i.test(process.env.ALLOW_RAW_KEYS ?? "");
const MCP_URL = new URL(`${PUBLIC_URL || "http://localhost"}/mcp`);

const ACCESS_TTL = 60 * 60; // 1 hour
const REFRESH_TTL = 90 * 24 * 60 * 60; // 90 days
const CODE_TTL = 5 * 60;

// ---------------------------------------------------------------- sealed tokens

const encKey = crypto.createHash("sha256").update(TOKEN_SECRET || "unset").digest();

function seal(kind: string, payload: object, ttlSec?: number): string {
  const body = JSON.stringify({ ...payload, k: kind, exp: ttlSec ? now() + ttlSec : undefined });
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey, iv);
  c.setAAD(Buffer.from(kind));
  const ct = Buffer.concat([c.update(body, "utf8"), c.final()]);
  return `ubmcp_${kind}_${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url")}`;
}

function unseal<T>(kind: string, token: string): T | undefined {
  const prefix = `ubmcp_${kind}_`;
  if (!token.startsWith(prefix)) return undefined;
  try {
    const raw = Buffer.from(token.slice(prefix.length), "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", encKey, raw.subarray(0, 12));
    d.setAAD(Buffer.from(kind));
    d.setAuthTag(raw.subarray(12, 28));
    const obj = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8"));
    if (obj.k !== kind || (obj.exp && obj.exp < now())) return undefined;
    return obj as T;
  } catch {
    return undefined;
  }
}

const now = () => Math.floor(Date.now() / 1000);

// ---------------------------------------------------------------- OAuth provider (stateless)

/** Client registrations are sealed into the client_id itself, so no storage is needed. */
const clientsStore: OAuthRegisteredClientsStore = {
  getClient: (clientId) => {
    const c = unseal<{ c: OAuthClientInformationFull }>("cl", clientId)?.c;
    return c ? { ...c, client_id: clientId } : undefined;
  },
  registerClient: (client) => {
    const issued = now();
    const full = { ...client, client_id_issued_at: issued } as OAuthClientInformationFull;
    full.client_id = seal("cl", { c: { ...full, client_id: "" } });
    return full;
  },
};

type PendingAuth = { cid: string; p: { state?: string; scopes?: string[]; codeChallenge: string; redirectUri: string } };
type Code = { cid: string; key: string; ch: string; ru: string; sc?: string[] };
type Refresh = { cid: string; key: string; sc?: string[] };
type Access = { cid: string; key: string; sc?: string[] };

function issueTokens(cid: string, key: string, scopes?: string[]): OAuthTokens {
  return {
    access_token: seal("at", { cid, key, sc: scopes } satisfies Access, ACCESS_TTL),
    token_type: "bearer",
    expires_in: ACCESS_TTL,
    refresh_token: seal("rt", { cid, key, sc: scopes } satisfies Refresh, REFRESH_TTL),
    scope: scopes?.join(" "),
  };
}

const provider: OAuthServerProvider = {
  get clientsStore() {
    return clientsStore;
  },

  // Show the sign-in page. The pending request is sealed into a hidden field.
  async authorize(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response) {
    const pending = seal(
      "pa",
      {
        cid: client.client_id,
        p: { state: params.state, scopes: params.scopes, codeChallenge: params.codeChallenge, redirectUri: params.redirectUri },
      } satisfies PendingAuth,
      15 * 60,
    );
    res.status(200).type("html").send(loginPage(pending, client.client_name));
  },

  async challengeForAuthorizationCode(client, code) {
    const c = unseal<Code>("ac", code);
    if (!c || c.cid !== client.client_id) throw new InvalidGrantError("Invalid or expired authorization code");
    return c.ch;
  },

  async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
    const c = unseal<Code>("ac", code);
    if (!c || c.cid !== client.client_id) throw new InvalidGrantError("Invalid or expired authorization code");
    if (redirectUri && redirectUri !== c.ru) throw new InvalidGrantError("redirect_uri mismatch");
    return issueTokens(c.cid, c.key, c.sc);
  },

  async exchangeRefreshToken(client, refreshToken) {
    const r = unseal<Refresh>("rt", refreshToken);
    if (!r || r.cid !== client.client_id) throw new InvalidGrantError("Invalid or expired refresh token");
    return issueTokens(r.cid, r.key, r.sc);
  },

  async verifyAccessToken(token): Promise<AuthInfo> {
    const a = unseal<Access & { exp: number }>("at", token);
    if (!a) throw new InvalidTokenError("Invalid or expired access token");
    return { token, clientId: a.cid, scopes: a.sc ?? [], expiresAt: a.exp, extra: { ubillKey: a.key } };
  },
};

// ---------------------------------------------------------------- app

const app = express();
app.disable("x-powered-by");
if (CONFIG_ERRORS.length) {
  app.use((_req, res) => {
    res
      .status(500)
      .type("text")
      .send(`ubill MCP server is not configured yet:\n\n- ${CONFIG_ERRORS.join("\n- ")}\n`);
  });
}
app.set("trust proxy", 1); // behind a TLS-terminating proxy (Fly, Render, Cloudflare, nginx…)

app.use(
  mcpAuthRouter({
    provider,
    issuerUrl: new URL(PUBLIC_URL || "http://localhost"),
    resourceServerUrl: MCP_URL,
    resourceName: "ubill",
    scopesSupported: ["ubill", "offline_access"],
    serviceDocumentationUrl: new URL("https://ubill.ge/api-docs"),
    clientRegistrationOptions: { clientIdGeneration: false, clientSecretExpirySeconds: 0 },
  }),
);

// Sign-in form POST: check the key against ubill, then redirect back with a code.
app.post("/oauth/login", express.urlencoded({ extended: false }), async (req: Request, res: Response) => {
  const pendingToken = String(req.body?.pending ?? "");
  const ubillKey = String(req.body?.key ?? "").trim();
  const pending = unseal<PendingAuth>("pa", pendingToken);
  if (!pending) return res.status(400).type("html").send(messagePage("შესვლის ბმულს ვადა გაუვიდა. დაბრუნდით და ხელახლა სცადეთ დაკავშირება."));
  if (!ubillKey) return res.status(400).type("html").send(loginPage(pendingToken, undefined, "შეიყვანეთ ubill-ის API გასაღები."));

  try {
    await new UbillClient(ubillKey, BASE).request("GET", "/sms/balance", { keyInQuery: true });
  } catch (e) {
    if (e instanceof UbillError && (e.httpStatus === 401 || e.httpStatus === 403)) {
      const why = e.httpStatus === 403 ? "ubill-მა ამ სერვერის IP არ მიიღო. დაამატეთ ის თქვენი გასაღების IP სიაში." : "ubill-მა ეს API გასაღები არ მიიღო. შეამოწმეთ და სცადეთ ხელახლა.";
      return res.status(400).type("html").send(loginPage(pendingToken, undefined, why));
    }
    // A key without SMS permission, or a ubill outage, shouldn't block sign-in.
    console.warn("key check skipped:", (e as Error).message);
  }

  const { p, cid } = pending;
  const code = seal("ac", { cid, key: ubillKey, ch: p.codeChallenge, ru: p.redirectUri, sc: p.scopes } satisfies Code, CODE_TTL);
  const target = new URL(p.redirectUri);
  target.searchParams.set("code", code);
  if (p.state) target.searchParams.set("state", p.state);
  res.redirect(302, target.toString());
});

// Bearer auth for /mcp: our OAuth access token, or a raw ubill key.
const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(MCP_URL);
async function auth(req: Request, res: Response, next: NextFunction) {
  const challenge = (err: string, desc: string) => {
    res
      .status(401)
      .set("WWW-Authenticate", `Bearer error="${err}", error_description="${desc}", resource_metadata="${resourceMetadataUrl}"`)
      .json({ error: err, error_description: desc });
  };
  const h = req.headers.authorization ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h) ?? (ALLOW_RAW_KEYS && h && !h.includes(" ") ? [h, h] : null);
  if (!m) return challenge("invalid_token", "Missing bearer token");
  const token = m[1].trim();

  if (token.startsWith("ubmcp_")) {
    try {
      const info = await provider.verifyAccessToken(token);
      (req as Request & { ubillKey?: string }).ubillKey = info.extra!.ubillKey as string;
      return next();
    } catch {
      return challenge("invalid_token", "Invalid or expired access token");
    }
  }
  if (!ALLOW_RAW_KEYS) return challenge("invalid_token", "Use OAuth to connect");
  (req as Request & { ubillKey?: string }).ubillKey = token; // raw ubill API key
  next();
}

// Stateless Streamable HTTP: a fresh server and transport for each request.
app.post("/mcp", auth, express.json({ limit: "20mb" }), async (req: Request, res: Response) => {
  const key = (req as Request & { ubillKey?: string }).ubillKey!;
  const server = createUbillServer(new UbillClient(key, BASE), READ_ONLY);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  }
});
const methodNotAllowed = (_req: Request, res: Response) =>
  res.status(405).set("Allow", "POST").json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
app.get("/mcp", methodNotAllowed);
app.delete("/mcp", methodNotAllowed);

app.get("/", (_req, res) => res.type("html").send(landingPage(MCP_URL.toString(), READ_ONLY)));
app.use("/logos", express.static(path.join(process.cwd(), "public", "logos"), { maxAge: "7d" }));
app.get("/healthz", (_req, res) => res.json({ ok: true }));

// Vercel imports the default export; everywhere else (Docker, VPS, local) we listen on PORT.
if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`ubill MCP (http) on :${PORT}, public ${MCP_URL}${READ_ONLY ? " [read-only]" : ""}`));
}
export default app;

// ---------------------------------------------------------------- pages

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function shell(inner: string) {
  return `<!doctype html><html lang="ka"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ubill-თან დაკავშირება</title><link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wght@400;600&family=Noto+Serif+Georgian:wght@500&family=Onest:wght@400;600&display=swap" rel="stylesheet"><style>
:root{color-scheme:dark}
body{font:15px/1.6 "Onest","Noto Sans Georgian",system-ui,sans-serif;background:#000;color:#F5F5F4;display:grid;place-items:center;min-height:100vh;margin:0;
background-image:radial-gradient(60% 45% at 50% 0%,rgba(255,255,255,.12),transparent 70%)}
.card{background:#0A0A0B;border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:30px;max-width:400px;width:calc(100% - 40px)}
h1{font:500 26px/1.2 "Noto Serif Georgian",Georgia,serif;margin:0 0 10px}
p{color:#A1A1A6;margin:0 0 22px}p b{color:#F5F5F4;font-weight:600}
label{font-weight:500;font-size:13.5px;color:#D4D4D8}
input{width:100%;box-sizing:border-box;padding:11px 13px;border:1px solid rgba(255,255,255,.16);border-radius:10px;font:14px ui-monospace,Menlo,monospace;margin:8px 0 18px;background:#000;color:#F5F5F4}
input:focus{outline:2px solid #F5F5F4;outline-offset:1px}
button{width:100%;padding:12px;border:0;border-radius:999px;background:#F5F5F4;color:#000;font:inherit;font-weight:600;cursor:pointer}
button:hover{background:#fff}
.err{background:rgba(248,113,113,.1);border:1px solid rgba(248,113,113,.35);color:#FCA5A5;padding:10px 12px;border-radius:10px;margin-bottom:18px;font-size:14px}
.unoff{margin:18px 0 0;padding:10px 12px;border:1px solid rgba(255,255,255,.16);border-radius:10px;font-size:13px;color:#A1A1A6}
small{display:block;color:#6E6E73;margin-top:16px;font-size:13px}</style></head><body><div class="card">${inner}</div></body></html>`;
}

function loginPage(pending: string, clientName?: string, error?: string) {
  return shell(`<h1>ubill-თან დაკავშირება</h1>
<p>${clientName ? `<b>${esc(clientName)}</b>` : "AI ასისტენტი"} ითხოვს წვდომას თქვენს ubill ანგარიშზე (SMS და ბილინგი).</p>
${error ? `<div class="err">${esc(error)}</div>` : ""}
<form method="post" action="/oauth/login">
<input type="hidden" name="pending" value="${esc(pending)}">
<label for="key">ubill-ის API გასაღები</label>
<input id="key" name="key" type="password" autocomplete="off" required autofocus>
<button type="submit">დაკავშირება</button>
</form>
<p class="unoff">არაოფიციალური კონექტორი, აგებული ubill.ge-ს API-ზე. ეს გვერდი არ არის ubill-ის.</p>
<small>გასაღებს იპოვით ubill-ის პანელში. ის ინახება მხოლოდ დაშიფრულ ტოკენში, რომელიც ასისტენტს აქვს, და არა მონაცემთა ბაზაში.</small>`);
}

function messagePage(msg: string) {
  return shell(`<h1>ubill-თან დაკავშირება</h1><p>${esc(msg)}</p>`);
}
