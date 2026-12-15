#!/usr/bin/env node
/**
 * ubill MCP server, local (stdio) mode for Claude Desktop / Claude Code.
 *
 * Env:
 *   UBILL_API_KEY    (required) company API key from ubill
 *   UBILL_BASE_URL   (optional) defaults to https://api.ubill.dev
 *   UBILL_READ_ONLY  (optional) "true" hides every tool that sends SMS or writes data
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { UbillClient } from "./client.js";
import { createUbillServer } from "./tools.js";

const apiKey = process.env.UBILL_API_KEY;
if (!apiKey) {
  console.error("UBILL_API_KEY is not set");
  process.exit(1);
}
const readOnly = /^(1|true|yes)$/i.test(process.env.UBILL_READ_ONLY ?? "");
const server = createUbillServer(new UbillClient(apiKey, process.env.UBILL_BASE_URL || undefined), readOnly);

await server.connect(new StdioServerTransport());
console.error(`ubill MCP server running (stdio)${readOnly ? " (read-only)" : ""}`);
