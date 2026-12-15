# ubill MCP server

> **Unofficial.** This is an independent project built on top of the public [ubill.ge API](https://ubill.ge/api-docs). It is not made by or affiliated with ubill. Built by [tianshanspace.ge](https://tianshanspace.ge/).

An MCP server for the [ubill.ge API](https://ubill.ge/api-docs). It lets Claude, ChatGPT or any MCP client send SMS, check balances and delivery, read incoming SMS, and manage billing customers, accounts and payments.

It runs two ways:

| Mode | Entry | Use it for |
|---|---|---|
| **Remote (HTTP)** | `dist/app.js` | Claude and ChatGPT **custom connectors**. Each user signs in with their own ubill key. |
| **Local (stdio)** | `dist/stdio.js` | Claude Desktop / Claude Code on your own machine, with one key in env |

## Tools (24)

| Area | Read | Write |
|---|---|---|
| SMS | `ubill_get_sms_balance`, `ubill_list_brand_names`, `ubill_get_delivery_report`, `ubill_list_incoming_sms`, `ubill_get_incoming_sms` | `ubill_send_sms`, `ubill_send_sms_personalized`, `ubill_create_brand_name`, `ubill_delete_brand_name` |
| Customers | `ubill_list_customers`, `ubill_get_customer`, `ubill_search_customers`, `ubill_get_customer_accounts` | `ubill_create_customer`, `ubill_edit_customer` |
| Accounts | `ubill_list_accounts`, `ubill_get_account`, `ubill_search_accounts` | `ubill_create_account`, `ubill_edit_account`, `ubill_set_account_credit` |
| Payments | `ubill_list_payments`, `ubill_get_account_payments` | `ubill_add_payment` |

Write tools carry `readOnlyHint: false` (and `destructiveHint` where it applies), so Claude and ChatGPT ask for confirmation before running them. Set `UBILL_READ_ONLY=true` to hide them completely.

---

## Remote mode: add as a connector in Claude and ChatGPT

### How sign-in works

The server is its own small OAuth 2.1 authorization server. It supports discovery, dynamic client registration, PKCE (S256) and refresh tokens, which is what both Claude and ChatGPT expect.

1. The user adds the connector URL `https://YOUR-DOMAIN/mcp`.
2. Claude or ChatGPT opens the server's **"Connect ubill"** page, and the user pastes their ubill API key.
3. The server checks the key against ubill, then issues tokens. The tokens are AES-256-GCM encrypted and carry the key, so there's **no database**, and every user works with their own ubill account.

Claude also has an **API key** sign-in option. With it, the user pastes their ubill key into Claude and Claude sends `Authorization: Bearer <key>`. The server accepts that too. Set `ALLOW_RAW_KEYS=false` to require OAuth only.

### 1. Deploy

Requirements: a **public HTTPS URL on port 443**. Claude won't connect on other ports, and ChatGPT also needs public HTTPS.

```bash
docker build -t ubill-mcp .
docker run -p 3000:3000 \
  -e PUBLIC_URL=https://ubill-mcp.example.com \
  -e TOKEN_SECRET="$(openssl rand -base64 48)" \
  ubill-mcp
```

Put it behind any TLS-terminating host: Fly.io, Render, Railway, Cloud Run, or a VPS with Caddy/nginx. Endpoints:

| Path | Purpose |
|---|---|
| `/mcp` | MCP endpoint (Streamable HTTP, stateless) |
| `/.well-known/oauth-protected-resource/mcp` | Protected-resource metadata |
| `/.well-known/oauth-authorization-server` | OAuth metadata |
| `/register`, `/authorize`, `/token`, `/revoke` | OAuth endpoints |
| `/oauth/login` | Handles the sign-in form |
| `/healthz` | Health check |

> **ubill IP allow-list:** if your ubill keys are restricted by IP, deploy on a host with a **static outbound IP** and add that IP in ubill. With the wrong IP, the sign-in page shows "ubill rejected this server's IP".

> **TOKEN_SECRET** must stay the same across restarts and replicas. If you change it, every user is signed out.

### 1b. Or deploy on Vercel

The project is ready for Vercel as is: `src/app.ts` exports the Express app, and Vercel runs it as a single function.

```bash
npm i -g vercel
vercel link
vercel env add TOKEN_SECRET production     # paste: openssl rand -base64 48
vercel env add PUBLIC_URL production       # e.g. https://mcp.ubill.ge (your custom domain)
vercel --prod
```

- If `PUBLIC_URL` isn't set, the server uses the project's production domain (`*.vercel.app`). Set it explicitly once you add a custom domain, and **don't change it afterwards**, because connected users would need to reconnect.
- `vercel.json` pins the function to `fra1` (Frankfurt), the region closest to Tbilisi. Change it if you like.
- **IP allow-listed ubill keys:** Vercel uses changing outbound IPs by default. Turn on **Static IPs** (Pro/Enterprise, paid add-on) in Project Settings, then allowlist those IPs in ubill. If ubill keys aren't IP-restricted, you don't need this.
- Preview deployments get their own URLs. Use only the production URL as the connector address.

### 2. Add in Claude

- **Pro / Max:** Customize → Connectors → **+ Add** → **Add custom connector**
- **Team / Enterprise:** an owner adds it in Organization settings → Connectors, then each member connects under Customize → Connectors.

Then:
- **URL:** `https://YOUR-DOMAIN/mcp`
- **Sign-in:** **OAuth**. Leave client ID/secret empty; Claude registers itself automatically. *Or* choose **API key → Authorization: Bearer** and paste a ubill key.

### 3. Add in ChatGPT

- Go to **chatgpt.com → Apps / Plugins → + → Add custom MCP server**. On Business/Enterprise/Edu, an admin may first need to allow custom MCP connectors in workspace settings.
- **URL:** `https://YOUR-DOMAIN/mcp`
- **Authentication:** **OAuth**. ChatGPT registers itself automatically.

Plus/Pro accounts may be limited to read-only tools for custom connectors. Business, Enterprise and Edu get write tools too.

### Local test before deploying

```bash
npm install && npm run build
PUBLIC_URL=http://localhost:3000 TOKEN_SECRET=$(openssl rand -base64 48) npm start
npx @modelcontextprotocol/inspector   # connect to http://localhost:3000/mcp
```

To reach it from Claude/ChatGPT without deploying, tunnel it with `cloudflared tunnel --url http://localhost:3000` or `ngrok http 3000`, and set `PUBLIC_URL` to the tunnel URL.

---

## Local mode (stdio)

```json
{
  "mcpServers": {
    "ubill": {
      "command": "node",
      "args": ["/absolute/path/to/ubill-mcp/dist/stdio.js"],
      "env": { "UBILL_API_KEY": "your-company-api-key" }
    }
  }
}
```

or `claude mcp add ubill -e UBILL_API_KEY=your-key -- node /absolute/path/to/ubill-mcp/dist/stdio.js`

## Environment

| Variable | Mode | Required | Default |
|---|---|---|---|
| `PUBLIC_URL` | http | yes | — |
| `TOKEN_SECRET` | http | yes (32+ chars) | — |
| `PORT` | http | no | `3000` |
| `ALLOW_RAW_KEYS` | http | no | `true` |
| `UBILL_API_KEY` | stdio | yes | — |
| `UBILL_BASE_URL` | both | no | `https://api.ubill.dev` |
| `UBILL_READ_ONLY` | both | no | `false` |

## Notes

- Any ubill `statusID` other than 0 becomes a tool error with a readable reason, for example `40 — not enough SMS balance`.
- Phone numbers must be digits only, in international format (`995599123456`).
- The docs don't show the path for *list all accounts*, so it is assumed to be `GET /v1/accounts`.
- Requests time out at 95 s because Cloudflare cuts ubill requests off at 100 s. Split very large sends.
- ubill's webhooks (delivery and inbound callbacks) push data to your own URL and aren't part of this server.
