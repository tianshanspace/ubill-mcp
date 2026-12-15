/**
 * All ubill tools. Shared by the stdio entry (index.ts) and the remote HTTP
 * entry (http.ts).
 */
import { McpServer, type ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z, type ZodRawShape } from "zod";
import { UbillClient, UbillError, type Query } from "./client.js";

export function createUbillServer(ubill: UbillClient, readOnly = false): McpServer {
const server = new McpServer({ name: "ubill", version: "1.2.0" });

// ---------------------------------------------------------------- helpers

const SEND_STATUS: Record<number, string> = {
  10: "brandID not found",
  20: "numbers not found",
  30: "message text is empty",
  40: "not enough SMS balance",
  47: "OTP limit/cooldown hit for a recipient",
  50: "no valid numbers found",
  60: "invalid sendTime format (use 'YYYY-MM-DD HH:mm', in the future)",
  90: "JSON error",
  99: "general error",
};
const BRAND_CREATE_STATUS: Record<number, string> = {
  10: "brandName is empty",
  20: "brandName must be 2–11 characters",
  30: "brandName contains unauthorized characters",
  40: "brandName already added",
  50: "wait until your previous brandName is authorized",
  60: "description is required",
  61: "description is over 500 characters",
  90: "JSON error",
  99: "general error",
};

type Out = { content: { type: "text"; text: string }[]; isError?: boolean };

async function run(
  fn: () => Promise<unknown>,
  statusMap?: Record<number, string>,
): Promise<Out> {
  try {
    const data = await fn();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  } catch (e) {
    let msg = e instanceof Error ? e.message : String(e);
    if (e instanceof UbillError) {
      const sid = Number((e.body as { statusID?: unknown })?.statusID);
      if (statusMap?.[sid]) msg += ` — ${statusMap[sid]}`;
      msg += `\n${JSON.stringify(e.body, null, 2)}`;
    }
    return { content: [{ type: "text", text: msg }], isError: true };
  }
}

const RO = { readOnlyHint: true, openWorldHint: true } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: true } as const;
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: true } as const;

/** Register a tool that changes something; skipped in read-only mode. */
function writeTool<S extends ZodRawShape>(
  name: string,
  config: { title: string; description: string; inputSchema: S; annotations: typeof WRITE | typeof DESTRUCTIVE },
  cb: ToolCallback<S>,
) {
  if (!readOnly) server.registerTool(name, config, cb);
}

const phone = z
  .string()
  .regex(/^\d{6,15}$/, "international format, digits only, no + or 00 (e.g. 995599123456)");
const id = z.union([z.number().int(), z.string().regex(/^\d+$/)]);

const numberEntry = z.object({
  number: z.string().describe("Phone number"),
  countryCode: z.string().optional().describe("Default +995"),
  isPrimary: z.boolean().optional(),
  smsEnabled: z.boolean().optional(),
  note: z.string().max(100).optional(),
});

// ---------------------------------------------------------------- SMS

server.registerTool(
  "ubill_get_sms_balance",
  { title: "Get SMS balance", description: "Remaining SMS credits on the ubill account.", inputSchema: {}, annotations: RO },
  () => run(() => ubill.request("GET", "/sms/balance", { keyInQuery: true })),
);

server.registerTool(
  "ubill_list_brand_names",
  {
    title: "List brand names",
    description: "List sender IDs (brand names) with their id and whether they are authorized. Use the id as brandID when sending.",
    inputSchema: {},
    annotations: RO,
  },
  () => run(() => ubill.request("GET", "/sms/brandNames")),
);

writeTool(
  "ubill_create_brand_name",
  {
    title: "Create brand name",
    description: "Register a new sender ID. It must be authorized by ubill before it can be used.",
    inputSchema: {
      brandName: z.string().min(2).max(11).describe("Sender name, 2–11 latin characters"),
      description: z.string().max(500).optional().describe("What the sender is used for (ubill may require it)"),
    },
    annotations: WRITE,
  },
  (a) => run(() => ubill.request("POST", "/sms/brandNameCreate", { body: a }), BRAND_CREATE_STATUS),
);

writeTool(
  "ubill_delete_brand_name",
  {
    title: "Delete brand name",
    description: "Delete a sender ID by its brandID.",
    inputSchema: { brandID: id },
    annotations: DESTRUCTIVE,
  },
  (a) => run(() => ubill.request("POST", "/sms/brandNameDelete", { body: { brandID: Number(a.brandID) } })),
);

const sendOptions = {
  brandID: id.describe("Sender ID from ubill_list_brand_names (must be authorized)"),
  otp: z.boolean().optional().describe("Mark as OTP. OTP has per-number cooldowns; only affected recipients are rejected."),
  stopList: z.boolean().optional().describe("false = skip the stop-list check (default: check it)"),
  sendTime: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
    .optional()
    .describe("Schedule for later, 'YYYY-MM-DD HH:mm' (Tbilisi time), must be in the future"),
  callbackUrl: z.string().url().optional().describe("Per-message delivery callback (needs a default callback configured in ubill)"),
};

writeTool(
  "ubill_send_sms",
  {
    title: "Send SMS",
    description:
      "Send one text to one or more numbers. Costs SMS credits and reaches real people, so confirm recipients and text with the user first. Returns smsID for ubill_get_delivery_report.",
    inputSchema: {
      ...sendOptions,
      numbers: z.array(phone).min(1).max(100_000),
      text: z.string().min(1),
    },
    annotations: WRITE,
  },
  (a) =>
    run(
      () => ubill.request("POST", "/sms/send", { body: { ...a, brandID: Number(a.brandID) } }),
      SEND_STATUS,
    ),
);

writeTool(
  "ubill_send_sms_personalized",
  {
    title: "Send personalized SMS",
    description:
      "Send a different text to each number in one request. Costs SMS credits and reaches real people, so confirm with the user first.",
    inputSchema: {
      ...sendOptions,
      messages: z.array(z.object({ number: phone, text: z.string().min(1) })).min(1).max(100_000),
    },
    annotations: WRITE,
  },
  ({ messages, ...rest }) =>
    run(
      () =>
        ubill.request("POST", "/sms/send", {
          body: { ...rest, brandID: Number(rest.brandID), numbers: messages },
        }),
      SEND_STATUS,
    ),
);

server.registerTool(
  "ubill_get_delivery_report",
  {
    title: "Get delivery report",
    description: "Per-number delivery status for an smsID. Status: 0 sent, 1 received, 2 not delivered, 3 awaiting status, 4 error.",
    inputSchema: { smsID: id },
    annotations: RO,
  },
  (a) => run(() => ubill.request("GET", `/sms/report/${encodeURIComponent(String(a.smsID))}`)),
);

server.registerTool(
  "ubill_list_incoming_sms",
  {
    title: "List incoming SMS",
    description:
      "List inbound SMS. Filter by a single `date` OR a `from`/`to` range (not both). Paginate with meta.nextCursor while meta.hasMore, reusing the same from/to. Needs the sms.inbound permission on the key.",
    inputSchema: {
      date: z.string().optional().describe("Single day, YYYY-MM-DD"),
      from: z.string().optional().describe("Range start date/time"),
      to: z.string().optional().describe("Range end date/time"),
      limit: z.number().int().min(1).max(100).optional().describe("Default 50"),
      cursor: z.string().uuid().optional().describe("meta.nextCursor from the previous page"),
    },
    annotations: RO,
  },
  (a) => {
    if (a.date && (a.from || a.to)) {
      return Promise.resolve<Out>({
        content: [{ type: "text", text: "Use either `date` or `from`/`to`, not both." }],
        isError: true,
      });
    }
    return run(() => ubill.request("GET", "/sms/inbound", { query: a as Query }));
  },
);

server.registerTool(
  "ubill_get_incoming_sms",
  {
    title: "Get incoming SMS",
    description: "Fetch one inbound SMS by its eventID (UUID).",
    inputSchema: { eventID: z.string().uuid() },
    annotations: RO,
  },
  (a) => run(() => ubill.request("GET", `/sms/inbound/${a.eventID}`)),
);

// ---------------------------------------------------------------- Customers

server.registerTool(
  "ubill_list_customers",
  { title: "List customers", description: "List all billing customers.", inputSchema: {}, annotations: RO },
  () => run(() => ubill.request("GET", "/customers")),
);

server.registerTool(
  "ubill_get_customer",
  { title: "Get customer", description: "Get one customer by id.", inputSchema: { id }, annotations: RO },
  (a) => run(() => ubill.request("GET", `/customers/${a.id}`)),
);

server.registerTool(
  "ubill_search_customers",
  {
    title: "Search customers",
    description: "Search customers by a field, e.g. type='mobile', value='995599123456'.",
    inputSchema: {
      type: z.string().describe("Field to search, e.g. mobile"),
      value: z.string(),
    },
    annotations: RO,
  },
  (a) => run(() => ubill.request("GET", "/customers/search", { query: a })),
);

server.registerTool(
  "ubill_get_customer_accounts",
  { title: "Get customer accounts", description: "List the accounts that belong to a customer.", inputSchema: { id }, annotations: RO },
  (a) => run(() => ubill.request("GET", `/customers/accounts/${a.id}`)),
);

const customerFields = {
  name: z.string().max(50).optional(),
  personalNo: z.string().max(11).optional(),
  email: z.string().email().optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  lang: z.enum(["ka", "en", "ru"]).optional(),
  address: z.string().max(50).optional(),
  column1: z.string().optional(),
  column2: z.string().optional(),
};

writeTool(
  "ubill_create_customer",
  {
    title: "Create customer",
    description: "Create a billing customer. Needs the customers.create permission.",
    inputSchema: {
      typeID: z.number().int().describe("Customer type id"),
      numbers: z.array(numberEntry).min(1),
      ...customerFields,
    },
    annotations: WRITE,
  },
  (a) => run(() => ubill.request("POST", "/customers/create", { body: a })),
);

writeTool(
  "ubill_edit_customer",
  {
    title: "Edit customer",
    description:
      "Partially update a customer; omitted fields stay as they are. Passing `numbers` REPLACES the whole list. Needs customers.edit and a Business package.",
    inputSchema: {
      id,
      typeID: z.number().int().optional(),
      numbers: z.array(numberEntry).optional(),
      ...customerFields,
    },
    annotations: WRITE,
  },
  ({ id: cid, ...body }) => run(() => ubill.request("POST", `/customers/edit/${cid}`, { body })),
);

// ---------------------------------------------------------------- Accounts

server.registerTool(
  "ubill_list_accounts",
  { title: "List accounts", description: "List all billing accounts.", inputSchema: {}, annotations: RO },
  () => run(() => ubill.request("GET", "/accounts")),
);

server.registerTool(
  "ubill_get_account",
  {
    title: "Get account",
    description: "Get one account by id (balance, status, mobile, mac, ip…).",
    inputSchema: { id },
    annotations: RO,
  },
  (a) => run(() => ubill.request("GET", `/accounts/${a.id}`)),
);

server.registerTool(
  "ubill_search_accounts",
  {
    title: "Search accounts",
    description: "Search accounts by a field, e.g. type='mobile', value='995599123456'.",
    inputSchema: { type: z.string(), value: z.string() },
    annotations: RO,
  },
  (a) => run(() => ubill.request("GET", "/accounts/search", { query: a })),
);

const accountFields = {
  name: z.string().max(50).optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  areaID: z.number().int().optional(),
  address: z.string().max(50).optional(),
  geoLocation: z.string().optional().describe("'lat,long'"),
  column1: z.string().max(50).optional(),
  column2: z.string().max(50).optional(),
  tariffID: z.number().int().optional(),
  groupID: z.number().int().optional(),
  tagsID: z.array(z.number().int()).optional(),
  numbers: z.array(numberEntry).optional(),
  mac: z.string().optional().describe("Required with the Network module"),
  onuMac: z.string().max(45).optional(),
  ipRangeID: z.number().int().optional().describe("Required with the Network module"),
  stbMac: z.string().max(45).optional().describe("IPTV module"),
  gpsProviderID: z.number().int().optional().describe("Required with the GPS module"),
  gpsTrackIdentifier: z.string().max(255).optional(),
};

writeTool(
  "ubill_create_account",
  {
    title: "Create account",
    description: "Create a billing account under a customer.",
    inputSchema: { customerID: z.number().int(), ...accountFields },
    annotations: WRITE,
  },
  (a) => run(() => ubill.request("POST", "/accounts/create", { body: a })),
);

writeTool(
  "ubill_edit_account",
  {
    title: "Edit account",
    description:
      "Partially update an account. Passing `numbers` REPLACES the whole list. statusID: 1 Active, 2 Passive, 3 Suspended, 4 Cancelled. Needs accounts.edit and a Business package.",
    inputSchema: {
      id,
      customerID: z.number().int().optional(),
      statusID: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
      ...accountFields,
    },
    annotations: WRITE,
  },
  ({ id: aid, ...body }) => run(() => ubill.request("POST", `/accounts/edit/${aid}`, { body })),
);

writeTool(
  "ubill_set_account_credit",
  {
    title: "Set account credit",
    description: "Give an account credit until a date (service stays on without payment until then).",
    inputSchema: {
      accountID: z.number().int(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD"),
    },
    annotations: WRITE,
  },
  (a) => run(() => ubill.request("POST", "/accounts/setCredit", { body: a })),
);

// ---------------------------------------------------------------- Payments

server.registerTool(
  "ubill_list_payments",
  { title: "List payments", description: "List all payments.", inputSchema: {}, annotations: RO },
  () => run(() => ubill.request("GET", "/payments")),
);

server.registerTool(
  "ubill_get_account_payments",
  { title: "Get account payments", description: "List payments for one account.", inputSchema: { id }, annotations: RO },
  (a) => run(() => ubill.request("GET", `/payments/account/${a.id}`)),
);

writeTool(
  "ubill_add_payment",
  {
    title: "Add payment",
    description: "Record a payment on an account (changes its balance). Confirm amount and account with the user first.",
    inputSchema: {
      accountID: z.number().int(),
      sum: z.number().positive(),
      comment: z.string().optional(),
      paySystem: z.string().optional().describe("e.g. WEB"),
    },
    annotations: WRITE,
  },
  (a) => run(() => ubill.request("POST", "/payments/add", { body: a })),
);


return server;
}
