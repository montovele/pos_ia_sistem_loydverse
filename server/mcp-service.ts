import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import type { DatabaseSync } from "node:sqlite";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { ActionPermission } from "./action-permissions";

const permissionSchema = z.enum([
  "process_sales",
  "save_open_tickets",
  "refund_sales",
  "view_reports",
  "manage_catalog",
  "manage_inventory",
  "manage_customers",
  "import_customers",
  "delete_customers",
  "manage_discounts",
  "manage_employees",
  "manage_recipes",
  "manage_order_types",
  "manage_printers",
  "manage_system_settings"
]);

const clientConfigSchema = z.array(z.object({
  id: z.string().min(1).max(80),
  token: z.string().min(32),
  user_id: z.number().int().positive(),
  store_ids: z.array(z.number().int().positive()).min(1),
  permissions: z.array(permissionSchema).min(1)
}).strict()).superRefine((clients, context) => {
  const ids = new Set<string>();
  const tokens = new Set<string>();
  for (const [index, client] of clients.entries()) {
    if (ids.has(client.id)) context.addIssue({ code: "custom", path: [index, "id"], message: "Client IDs must be unique." });
    ids.add(client.id);
    const tokenDigest = createHash("sha256").update(client.token).digest("hex");
    if (tokens.has(tokenDigest)) context.addIssue({ code: "custom", path: [index, "token"], message: "Client tokens must be unique." });
    tokens.add(tokenDigest);
    if (new Set(client.store_ids).size !== client.store_ids.length) {
      context.addIssue({ code: "custom", path: [index, "store_ids"], message: "Store grants must be unique." });
    }
    if (new Set(client.permissions).size !== client.permissions.length) {
      context.addIssue({ code: "custom", path: [index, "permissions"], message: "Permission grants must be unique." });
    }
  }
});

const clientGrantSchema = z.object({
  store_ids: z.array(z.number().int().positive()).min(1),
  permissions: z.array(permissionSchema).min(1)
}).strict().superRefine((client, context) => {
  if (new Set(client.store_ids).size !== client.store_ids.length) {
    context.addIssue({ code: "custom", path: ["store_ids"], message: "Store grants must be unique." });
  }
  if (new Set(client.permissions).size !== client.permissions.length) {
    context.addIssue({ code: "custom", path: ["permissions"], message: "Permission grants must be unique." });
  }
});

const createClientSchema = z.object({
  name: z.string().trim().min(1).max(80),
  userId: z.number().int().positive(),
  storeIds: z.array(z.number().int().positive()).min(1).max(100),
  permissions: z.array(permissionSchema).min(1)
}).strict().superRefine((client, context) => {
  if (new Set(client.storeIds).size !== client.storeIds.length) {
    context.addIssue({ code: "custom", path: ["storeIds"], message: "Store grants must be unique." });
  }
  if (new Set(client.permissions).size !== client.permissions.length) {
    context.addIssue({ code: "custom", path: ["permissions"], message: "Permission grants must be unique." });
  }
});

type McpPermission = z.infer<typeof permissionSchema>;
interface McpClient {
  id: string;
  user_id: number;
  store_ids: number[];
  permissions: McpPermission[];
  tokenDigest: Buffer;
  source: "environment" | "dashboard";
}
interface StoredMcpClient extends McpClient {
  name: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  active: number;
}
type ProposalStatus = "pending" | "processing" | "approved" | "rejected" | "failed" | "expired";

const idSchema = z.number().int().positive();
const quantitySchema = z.number().finite().positive().max(1_000_000_000);
const moneySchema = z.number().finite().min(0).max(100_000_000);
const saleLineSchema = z.object({
  productId: idSchema,
  variantId: idSchema.optional(),
  quantity: quantitySchema,
  modifierOptionIds: z.array(idSchema).max(50).optional(),
  discount: moneySchema.optional()
}).strict();
const paymentSchema = z.object({
  method: z.string().min(1).max(80),
  amount: moneySchema,
  cashReceived: moneySchema.optional()
}).strict();
const inventoryLineSchema = z.object({
  productId: idSchema,
  quantity: z.number().finite().min(0).max(1_000_000_000),
  unitCode: z.string().min(1).max(40).optional()
}).strict();
const productFieldsSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  sku: z.string().max(80).optional(),
  price: moneySchema.optional(),
  category: z.string().max(100).optional(),
  stock: z.number().finite().min(0).max(1_000_000_000).optional(),
  color1: z.string().max(30).optional(),
  color2: z.string().max(30).optional(),
  unitCode: z.string().min(1).max(40).optional(),
  packageUnitCode: z.string().max(40).optional(),
  packageFactor: z.number().finite().min(0).max(1_000_000_000).optional(),
  taxIds: z.array(idSchema).max(100).optional()
}).strict();

const proposalSchemas = {
  "sale.create": z.object({
    lines: z.array(saleLineSchema).min(1).max(200),
    discount: moneySchema.optional(),
    discountId: idSchema.nullable().optional(),
    paymentMethod: z.string().max(80).optional(),
    payments: z.array(paymentSchema).min(1).max(20).optional(),
    currency: z.enum(["MXN", "USD"]).optional(),
    orderType: z.string().max(80).optional()
  }).strict(),
  "sale.refund": z.object({
    saleId: z.string().min(1).max(100),
    lines: z.array(z.object({ saleLineId: idSchema, quantity: quantitySchema }).strict()).min(1).max(200).optional()
  }).strict(),
  "shift.open": z.object({ openingCash: moneySchema }).strict(),
  "shift.close": z.object({
    closingCash: moneySchema,
    closeReason: z.string().max(500).optional()
  }).strict(),
  "shift.cash_movement": z.object({
    type: z.enum(["cash_in", "cash_out"]),
    amount: z.number().finite().positive().max(100_000_000),
    reason: z.string().max(200)
  }).strict(),
  "inventory.adjust": z.object({
    reason: z.enum(["receive_items", "inventory_count", "loss", "damaged"]),
    notes: z.string().max(500).optional(),
    lines: z.array(inventoryLineSchema).min(1).max(200)
  }).strict(),
  "catalog.product.create": productFieldsSchema.extend({
    name: z.string().min(2).max(80),
    price: moneySchema
  }).strict(),
  "catalog.product.update": z.object({
    productId: idSchema,
    changes: productFieldsSchema.refine((value) => Object.keys(value).length > 0, "Provide at least one product field to update.")
  }).strict()
} satisfies Record<string, z.ZodType>;

type ProposalAction = keyof typeof proposalSchemas;
type McpActivityEventType = "request" | "tool_call";
type McpActivityStatus = "transport_ok" | "transport_error" | "success" | "rejected" | "failed";

interface McpActivityInput {
  clientId: string;
  clientSource: McpClient["source"];
  userId: number;
  eventType: McpActivityEventType;
  protocolMethod: string;
  toolName?: string | null;
  action?: string | null;
  storeId?: number | null;
  status: McpActivityStatus;
  durationMs: number;
  createdAt?: string;
}

type SalesSummaryToolArgs = { store_id: number; from: string; until: string };
type InventoryStatusToolArgs = { store_id: number };
type ListProductsToolArgs = { store_id: number; search?: string; limit?: number };
type ProposeActionToolArgs = { action: ProposalAction; store_id: number; payload: Record<string, unknown> };
type PosApiRequestArgs = {
  store_id: number;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  query?: Record<string, string | number | boolean>;
  body?: Record<string, unknown>;
};

const mcpApiRoutes: Array<{
  method: PosApiRequestArgs["method"];
  path: RegExp;
  permission: ActionPermission;
  alsoAllowed?: ActionPermission[];
  adminOnly?: boolean;
}> = [
  { method: "GET", path: /^\/api\/products$/, permission: "view_reports", alsoAllowed: ["manage_catalog", "manage_inventory"] },
  { method: "GET", path: /^\/api\/products\/\d+\/(?:modifiers|variants)$/, permission: "manage_catalog" },
  { method: "POST", path: /^\/api\/products\/\d+\/variants$/, permission: "manage_catalog" },
  { method: "PUT", path: /^\/api\/product-variants\/\d+$/, permission: "manage_catalog" },
  { method: "DELETE", path: /^\/api\/product-variants\/\d+$/, permission: "manage_catalog" },
  { method: "GET", path: /^\/api\/modifiers(?:\/manage)?$/, permission: "manage_catalog" },
  { method: "POST", path: /^\/api\/modifiers$/, permission: "manage_catalog" },
  { method: "PUT", path: /^\/api\/modifiers\/\d+$/, permission: "manage_catalog" },
  { method: "POST", path: /^\/api\/modifiers\/\d+\/(?:archive|restore|assign)$/, permission: "manage_catalog" },
  { method: "DELETE", path: /^\/api\/modifiers\/\d+\/assign\/\d+$/, permission: "manage_catalog" },
  { method: "POST", path: /^\/api\/products$/, permission: "manage_catalog" },
  { method: "PUT", path: /^\/api\/products\/\d+$/, permission: "manage_catalog" },
  { method: "DELETE", path: /^\/api\/products\/\d+$/, permission: "manage_catalog" },
  { method: "GET", path: /^\/api\/categories$/, permission: "view_reports", alsoAllowed: ["manage_catalog"] },
  { method: "POST", path: /^\/api\/categories$/, permission: "manage_catalog" },
  { method: "PUT", path: /^\/api\/categories\/\d+$/, permission: "manage_catalog" },
  { method: "DELETE", path: /^\/api\/categories\/\d+$/, permission: "manage_catalog" },
  { method: "POST", path: /^\/api\/categories\/archive$/, permission: "manage_catalog" },
  { method: "POST", path: /^\/api\/categories\/\d+\/restore$/, permission: "manage_catalog" },
  { method: "GET", path: /^\/api\/categories\/manage$/, permission: "manage_catalog" },
  { method: "GET", path: /^\/api\/categories\/colors$/, permission: "view_reports", alsoAllowed: ["manage_catalog"] },
  { method: "GET", path: /^\/api\/customers(?:\/\d+\/loyalty)?$/, permission: "manage_customers" },
  { method: "POST", path: /^\/api\/customers$/, permission: "manage_customers" },
  { method: "POST", path: /^\/api\/customers\/import$/, permission: "import_customers" },
  { method: "PUT", path: /^\/api\/customers\/\d+$/, permission: "manage_customers" },
  { method: "DELETE", path: /^\/api\/customers\/\d+$/, permission: "delete_customers" },
  { method: "GET", path: /^\/api\/suppliers$/, permission: "manage_inventory" },
  { method: "POST", path: /^\/api\/suppliers$/, permission: "manage_inventory" },
  { method: "PUT", path: /^\/api\/suppliers\/\d+$/, permission: "manage_inventory" },
  { method: "DELETE", path: /^\/api\/suppliers\/\d+$/, permission: "manage_inventory" },
  { method: "GET", path: /^\/api\/inventory\/(?:counts(?:\/\d+)?|receipts|movements|history|receipt-history|adjustments|valuation)$/, permission: "manage_inventory" },
  { method: "POST", path: /^\/api\/inventory\/(?:\d+\/adjust|counts(?:\/\d+\/(?:cancel|complete))?|receive|adjustments)$/, permission: "manage_inventory" },
  { method: "PUT", path: /^\/api\/inventory\/counts\/\d+$/, permission: "manage_inventory" },
  { method: "GET", path: /^\/api\/purchase-orders$/, permission: "manage_inventory" },
  { method: "POST", path: /^\/api\/purchase-orders(?:\/\d+\/(?:send|receive|cancel))?$/, permission: "manage_inventory" },
  { method: "GET", path: /^\/api\/stock-transfers(?:\/stock-preview)?$/, permission: "manage_inventory" },
  { method: "POST", path: /^\/api\/stock-transfers(?:\/\d+\/(?:dispatch|receive|cancel))?$/, permission: "manage_inventory" },
  { method: "GET", path: /^\/api\/users$/, permission: "manage_employees" },
  { method: "POST", path: /^\/api\/users$/, permission: "manage_employees" },
  { method: "PUT", path: /^\/api\/users\/\d+$/, permission: "manage_employees" },
  { method: "GET", path: /^\/api\/discounts$/, permission: "manage_discounts" },
  { method: "POST", path: /^\/api\/discounts(?:\/archive)?$/, permission: "manage_discounts" },
  { method: "PUT", path: /^\/api\/discounts\/\d+(?:\/status)?$/, permission: "manage_discounts" },
  { method: "GET", path: /^\/api\/recipes$/, permission: "manage_recipes" },
  { method: "POST", path: /^\/api\/recipes$/, permission: "manage_recipes" },
  { method: "PUT", path: /^\/api\/recipes\/\d+$/, permission: "manage_recipes" },
  { method: "DELETE", path: /^\/api\/recipes\/\d+$/, permission: "manage_recipes" },
  { method: "GET", path: /^\/api\/productions(?:\/\d+|\/export\.csv)?$/, permission: "manage_recipes" },
  { method: "POST", path: /^\/api\/productions(?:\/\d+\/reverse)?$/, permission: "manage_recipes" },
  { method: "GET", path: /^\/api\/pos-settings\/order-types$/, permission: "manage_order_types" },
  { method: "GET", path: /^\/api\/pos-settings\/kitchen-printers$/, permission: "manage_printers" },
  { method: "PUT", path: /^\/api\/pos-settings\/order-types$/, permission: "manage_order_types" },
  { method: "PUT", path: /^\/api\/pos-settings\/kitchen-printers$/, permission: "manage_printers" },
  { method: "GET", path: /^\/api\/pos-settings\/(?:receipt|open-tickets)$/, permission: "manage_system_settings", adminOnly: true },
  { method: "PUT", path: /^\/api\/pos-settings\/(?:receipt|open-tickets)$/, permission: "manage_system_settings", adminOnly: true },
  { method: "GET", path: /^\/api\/(?:system-settings|payment-methods|taxes|tax-settings)$/, permission: "manage_system_settings", adminOnly: true },
  { method: "PUT", path: /^\/api\/(?:system-settings|payment-methods|tax-settings)$/, permission: "manage_system_settings", adminOnly: true },
  { method: "POST", path: /^\/api\/(?:payment-methods\/custom|taxes)$/, permission: "manage_system_settings", adminOnly: true },
  { method: "PUT", path: /^\/api\/(?:payment-methods\/custom|taxes)\/\d+$/, permission: "manage_system_settings", adminOnly: true },
  { method: "DELETE", path: /^\/api\/taxes\/\d+$/, permission: "manage_system_settings", adminOnly: true },
  { method: "POST", path: /^\/api\/sales$/, permission: "process_sales" },
  { method: "GET", path: /^\/api\/sales$/, permission: "view_reports" },
  { method: "POST", path: /^\/api\/sales\/[^/]+\/refund$/, permission: "refund_sales" },
  { method: "GET", path: /^\/api\/shifts\/current$/, permission: "process_sales" },
  { method: "POST", path: /^\/api\/shifts\/(?:open|close|cash-movements)$/, permission: "process_sales" },
  { method: "GET", path: /^\/api\/open-tickets(?:\/\d+)?$/, permission: "save_open_tickets" },
  { method: "POST", path: /^\/api\/open-tickets$/, permission: "save_open_tickets" },
  { method: "PUT", path: /^\/api\/open-tickets\/\d+$/, permission: "save_open_tickets" },
  { method: "DELETE", path: /^\/api\/open-tickets\/\d+$/, permission: "save_open_tickets" },
  { method: "GET", path: /^\/api\/reports\/(?:sales-summary|sales-by-item|sales-by-category|sales-by-employee|sales-by-payment-type|sales-by-modifier|discounts|taxes|cash-drawer(?:\/\d+)?|receipts|summary)$/, permission: "view_reports" },
  { method: "POST", path: /^\/api\/reports\/daily\/generate$/, permission: "view_reports" },
  { method: "GET", path: /^\/api\/exports\/sales\/(?:csv|json)$/, permission: "view_reports" },
  { method: "GET", path: /^\/api\/exports\/products\/(?:csv|json)$/, permission: "manage_catalog" },
  { method: "GET", path: /^\/api\/exports\/customers\/csv$/, permission: "manage_customers" },
  { method: "GET", path: /^\/api\/exports\/inventory-movements\/csv$/, permission: "manage_inventory" }
];

export function resolveMcpApiPermission(method: string, path: string) {
  return mcpApiRoutes.find((route) => route.method === method && route.path.test(path)) || null;
}

class McpBusinessOperationError extends Error {
  constructor(message: string, readonly outcomeUnknown: boolean) {
    super(message);
  }
}

const actionPermission: Record<ProposalAction, ActionPermission> = {
  "sale.create": "process_sales",
  "sale.refund": "refund_sales",
  "shift.open": "process_sales",
  "shift.close": "process_sales",
  "shift.cash_movement": "process_sales",
  "inventory.adjust": "manage_inventory",
  "catalog.product.create": "manage_catalog",
  "catalog.product.update": "manage_catalog"
};

interface McpRouteDependencies {
  userIsActive(userId: number): boolean;
  isAdmin(userId: number): boolean;
  storeIsAccessible(userId: number, storeId: number): boolean;
  getUserStores(userId: number): Array<{ id: number; name: string }>;
  userHasPermission(userId: number, permission: ActionPermission): boolean;
  createMcpSession(userId: number, storeId: number): string;
  deleteMcpSession(sessionId: string): void;
  canAccessBackOffice(userId: number, request: Request): boolean;
  audit(userId: number, action: string, entityType: string, entityId: string, metadata?: unknown): void;
  requireUser: (request: Request, response: Response, next: (error?: unknown) => void) => void;
}

export function parseMcpClients(raw: string | undefined): McpClient[] {
  if (!raw?.trim()) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("POS_MCP_CLIENTS must contain a valid JSON array.");
  }
  const parsed = clientConfigSchema.safeParse(value);
  if (!parsed.success) throw new Error(`POS_MCP_CLIENTS is invalid: ${parsed.error.issues[0]?.message || "invalid configuration"}`);
  return parsed.data.map((client) => ({
    id: client.id,
    user_id: client.user_id,
    store_ids: client.store_ids,
    permissions: client.permissions,
    tokenDigest: createHash("sha256").update(client.token).digest(),
    source: "environment"
  }));
}

function getStoredMcpClients(db: DatabaseSync, activeOnly = false): StoredMcpClient[] {
  const rows = db.prepare(`
    SELECT id,name,user_id,token_digest,store_ids,permissions,active,created_at,last_used_at,revoked_at
    FROM mcp_clients
    ${activeOnly ? "WHERE active=1" : ""}
    ORDER BY created_at DESC
  `).all() as Array<{
    id: string;
    name: string;
    user_id: number;
    token_digest: string;
    store_ids: string;
    permissions: string;
    active: number;
    created_at: string;
    last_used_at: string | null;
    revoked_at: string | null;
  }>;
  return rows.map((row) => {
    const grants = clientGrantSchema.safeParse({
      store_ids: JSON.parse(row.store_ids),
      permissions: JSON.parse(row.permissions)
    });
    if (!grants.success || !/^[a-f0-9]{64}$/i.test(row.token_digest)) {
      throw new Error(`Stored MCP client "${row.id}" has invalid configuration.`);
    }
    return {
      id: row.id,
      name: row.name,
      user_id: row.user_id,
      store_ids: grants.data.store_ids,
      permissions: grants.data.permissions,
      tokenDigest: Buffer.from(row.token_digest, "hex"),
      source: "dashboard",
      active: row.active,
      created_at: row.created_at,
      last_used_at: row.last_used_at,
      revoked_at: row.revoked_at
    };
  });
}

export function validateMcpProposal(action: string, payload: unknown) {
  if (!Object.prototype.hasOwnProperty.call(proposalSchemas, action)) {
    return { success: false as const };
  }
  return proposalSchemas[action as ProposalAction].safeParse(payload);
}

function bearerToken(request: Request) {
  const value = request.get("authorization") || "";
  const match = /^Bearer ([^\s]+)$/i.exec(value);
  return match?.[1] || null;
}

function findClient(clients: readonly McpClient[], token: string | null) {
  const digest = createHash("sha256").update(token || "").digest();
  let match: McpClient | undefined;
  for (const client of clients) {
    if (timingSafeEqual(client.tokenDigest, digest)) match = client;
  }
  return match;
}

function jsonResult(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value as Record<string, unknown>
  };
}

function toolError(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function validateMcpStoreScope(
  value: unknown,
  allowedStoreIds: readonly number[]
): string | null {
  const allowed = new Set(allowedStoreIds);
  const storeKeys = new Set(["storeid", "store_id", "storeids", "store_ids", "sourcestoreid", "destinationstoreid"]);
  const parseIds = (input: unknown): number[] | null => {
    const values = Array.isArray(input) ? input : typeof input === "string" && input.includes(",")
      ? input.split(",")
      : [input];
    const ids = values.map((entry) => {
      if (typeof entry !== "number" && typeof entry !== "string") return NaN;
      const text = String(entry);
      return /^\d+$/.test(text) ? Number(text) : NaN;
    });
    return ids.length > 0 && ids.every((id) => Number.isSafeInteger(id) && id > 0) ? ids : null;
  };
  const visit = (entry: unknown): string | null => {
    if (!entry || typeof entry !== "object") return null;
    if (Array.isArray(entry)) {
      for (const child of entry) {
        const error = visit(child);
        if (error) return error;
      }
      return null;
    }
    for (const [key, child] of Object.entries(entry)) {
      if (storeKeys.has(key.toLowerCase())) {
        const ids = parseIds(child);
        if (!ids || ids.some((id) => !allowed.has(id))) {
          return "The request references a store outside this client's authorized scope.";
        }
      }
      const error = visit(child);
      if (error) return error;
    }
    return null;
  };
  return visit(value);
}

function recordMcpActivity(db: DatabaseSync, activity: McpActivityInput) {
  try {
    db.prepare(`
      INSERT INTO mcp_activity_logs
        (client_id,client_source,user_id,event_type,protocol_method,tool_name,action,store_id,status,duration_ms,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      activity.clientId,
      activity.clientSource,
      activity.userId,
      activity.eventType,
      activity.protocolMethod,
      activity.toolName || null,
      activity.action || null,
      activity.storeId || null,
      activity.status,
      Math.max(0, Math.round(activity.durationMs)),
      activity.createdAt || new Date().toISOString()
    );
  } catch (error) {
    console.error("Could not record MCP activity:", error);
  }
}

function trackMcpTool<Args extends { store_id: number; action?: string }>(
  db: DatabaseSync,
  client: McpClient,
  toolName: string,
  handler: (args: Args) => CallToolResult | Promise<CallToolResult>
) {
  return async (args: Args): Promise<CallToolResult> => {
    const startedAt = Date.now();
    const action = typeof args.action === "string" &&
      Object.prototype.hasOwnProperty.call(proposalSchemas, args.action)
      ? args.action
      : null;
    const record = (status: McpActivityStatus) => recordMcpActivity(db, {
      clientId: client.id,
      clientSource: client.source,
      userId: client.user_id,
      eventType: "tool_call",
      protocolMethod: "tools/call",
      toolName,
      action,
      storeId: Number.isSafeInteger(args.store_id) && args.store_id > 0 ? args.store_id : null,
      status,
      durationMs: Date.now() - startedAt
    });
    try {
      const result = await handler(args);
      record(result.isError ? "rejected" : "success");
      return result;
    } catch (error) {
      record("failed");
      throw error;
    }
  };
}

const mcpProtocolMethods = new Set([
  "initialize",
  "ping",
  "tools/list",
  "tools/call",
  "resources/list",
  "resources/read",
  "prompts/list"
]);
const mcpToolNames = new Set(["get_sales_summary", "get_inventory_status", "list_products", "propose_action", "call_pos_api"]);

function describeMcpRequest(body: unknown) {
  const request = typeof body === "object" && body !== null && !Array.isArray(body)
    ? body as Record<string, unknown>
    : {};
  const method = typeof request.method === "string" && mcpProtocolMethods.has(request.method)
    ? request.method
    : "other";
  const params = typeof request.params === "object" && request.params !== null && !Array.isArray(request.params)
    ? request.params as Record<string, unknown>
    : {};
  const toolName = method === "tools/call" && typeof params.name === "string" && mcpToolNames.has(params.name)
    ? params.name
    : null;
  const args = typeof params.arguments === "object" && params.arguments !== null && !Array.isArray(params.arguments)
    ? params.arguments as Record<string, unknown>
    : {};
  const action = toolName === "propose_action" &&
    typeof args.action === "string" &&
    Object.prototype.hasOwnProperty.call(proposalSchemas, args.action)
    ? args.action
    : null;
  return {
    protocolMethod: method,
    toolName,
    action,
    storeId: Number.isSafeInteger(args.store_id) && Number(args.store_id) > 0
      ? Number(args.store_id)
      : null
  };
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) return null;
  return value;
}

function createMcpServer(
  db: DatabaseSync,
  client: McpClient,
  dependencies: McpRouteDependencies,
  port: number
) {
  const server = new McpServer({ name: "Pandemana POS", version: "1.0.0" });
  const authorizeStore = (storeId: number, permission: ActionPermission) => {
    if (!client.store_ids.includes(storeId) || !dependencies.storeIsAccessible(client.user_id, storeId)) {
      return "The requested store is outside this client's authorized scope.";
    }
    if (!client.permissions.some((clientPermission) => clientPermission === permission) ||
      !dependencies.userHasPermission(client.user_id, permission)) {
      return "The client owner no longer has the required POS permission.";
    }
    return null;
  };

  server.registerTool("get_sales_summary", {
    title: "Get sales summary",
    description: "Return daily sales totals by currency for an authorized store and date range (maximum 31 days).",
    inputSchema: {
      store_id: idSchema,
      from: z.string(),
      until: z.string()
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, trackMcpTool<SalesSummaryToolArgs>(db, client, "get_sales_summary", ({ store_id, from, until }) => {
    const denied = authorizeStore(store_id, "view_reports");
    if (denied) return toolError(denied);
    const fromDate = parseDate(from);
    const untilDate = parseDate(until);
    if (!fromDate || !untilDate || untilDate < fromDate) return toolError("Use a valid inclusive date range.");
    const start = Date.parse(`${fromDate}T00:00:00.000Z`);
    const end = Date.parse(`${untilDate}T00:00:00.000Z`) + 86_400_000;
    if (end - start > 31 * 86_400_000) return toolError("Date ranges are limited to 31 days.");
    const totals = db.prepare(`
      SELECT s.currency,COUNT(*) AS tickets,
             COALESCE(SUM(s.subtotal),0) AS gross_sales,
             COALESCE(SUM(s.discount),0) AS discounts,
             COALESCE(SUM(s.tax),0) AS taxes,
             COALESCE(SUM(COALESCE(refunds.amount,0)),0) AS refunds,
             COALESCE(SUM(s.total-COALESCE(refunds.amount,0)),0) AS collected
      FROM sales s
      LEFT JOIN (
        SELECT sale_id,SUM(amount) AS amount FROM sale_refunds GROUP BY sale_id
      ) refunds ON refunds.sale_id=s.id
      WHERE s.store_id=? AND s.created_at>=? AND s.created_at<?
        AND s.status IN ('completed','partially_refunded')
      GROUP BY s.currency ORDER BY s.currency
    `).all(store_id, new Date(start).toISOString(), new Date(end).toISOString());
    return jsonResult({ store_id, from: fromDate, until: untilDate, totals });
  }));

  server.registerTool("get_inventory_status", {
    title: "Get inventory status",
    description: "Return aggregate stock levels for an authorized store without employee or customer data.",
    inputSchema: { store_id: idSchema },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, trackMcpTool<InventoryStatusToolArgs>(db, client, "get_inventory_status", ({ store_id }) => {
    const denied = authorizeStore(store_id, "view_reports");
    if (denied) return toolError(denied);
    const status = db.prepare(`
      SELECT COUNT(*) AS active_products,
             COALESCE(SUM(COALESCE(ss.quantity,0)),0) AS units_on_hand,
             COALESCE(SUM(CASE WHEN COALESCE(ss.quantity,0)=0 THEN 1 ELSE 0 END),0) AS out_of_stock_products,
             COALESCE(SUM(CASE WHEN COALESCE(ss.quantity,0)<15 THEN 1 ELSE 0 END),0) AS low_stock_products
      FROM products p
      LEFT JOIN store_stock ss ON ss.product_id=p.id AND ss.store_id=?
      WHERE p.active=1
    `).get(store_id);
    return jsonResult({ store_id, low_stock_threshold: 15, ...status });
  }));

  server.registerTool("list_products", {
    title: "List products",
    description: "List up to 100 active products with their stock for an authorized store.",
    inputSchema: {
      store_id: idSchema,
      search: z.string().max(100).optional(),
      limit: z.number().int().min(1).max(100).optional()
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, trackMcpTool<ListProductsToolArgs>(db, client, "list_products", ({ store_id, search, limit }) => {
    const denied = authorizeStore(store_id, "view_reports");
    if (denied) return toolError(denied);
    const products = db.prepare(`
      SELECT p.id,p.name,p.sku,p.price,p.category_id AS categoryId,
             COALESCE(ss.quantity,0) AS stock,p.unit_code AS unitCode
      FROM products p LEFT JOIN store_stock ss ON ss.product_id=p.id AND ss.store_id=?
      WHERE p.active=1 AND (?='' OR p.name LIKE '%' || ? || '%' OR p.sku LIKE '%' || ? || '%')
      ORDER BY p.name,p.id LIMIT ?
    `).all(store_id, search || "", search || "", search || "", limit || 100);
    return jsonResult({ store_id, products });
  }));

  server.registerTool("call_pos_api", {
    title: "Operate the POS API",
    description: "Run an allowlisted POS operation using this client's granted permissions and store scope. Supports CRUD, reports, exports, sales, inventory, customers, recipes, and settings. Report/file data is returned to the caller; this does not print to a physical printer.",
    inputSchema: {
      store_id: idSchema,
      method: z.enum(["GET", "POST", "PUT", "DELETE"]),
      path: z.string().min(1).max(180),
      query: z.record(z.string(), z.union([z.string().max(500), z.number().finite(), z.boolean()])).optional(),
      body: z.record(z.string(), z.unknown()).optional()
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
  }, trackMcpTool<PosApiRequestArgs>(db, client, "call_pos_api", async ({ store_id, method, path, query, body }) => {
    const route = resolveMcpApiPermission(method, path);
    if (!route) return toolError("This POS API route is not available through MCP.");
    if (!client.store_ids.includes(store_id) || !dependencies.storeIsAccessible(client.user_id, store_id)) {
      return toolError("The requested store is outside this client's authorized scope.");
    }
    const grantedPermissions = [route.permission, ...(route.alsoAllowed || [])];
    if (!grantedPermissions.some((permission) =>
      client.permissions.includes(permission) && dependencies.userHasPermission(client.user_id, permission)
    )) {
      return toolError("The client owner no longer has any required POS permission for this operation.");
    }
    if (route.adminOnly && !dependencies.isAdmin(client.user_id)) {
      return toolError("This POS operation is restricted to administrator accounts.");
    }
    if (/^\/api\/users(?:\/\d+)?$/.test(path) && dependencies.isAdmin(client.user_id)) {
      const ownerStoreIds = dependencies.getUserStores(client.user_id).map(({ id }) => id);
      if (ownerStoreIds.some((id) => !client.store_ids.includes(id))) {
        return toolError("Employee administration for an administrator requires granting all of that user's accessible stores.");
      }
      if (typeof body?.role === "string" && body.role.toLowerCase() === "admin") {
        return toolError("MCP cannot create or promote administrator accounts.");
      }
    }
    const allowedStoreIds = client.store_ids.filter((id) =>
      dependencies.storeIsAccessible(client.user_id, id)
    );
    const storeScopeError = validateMcpStoreScope({ query, body }, allowedStoreIds);
    if (storeScopeError) return toolError(storeScopeError);
    if (query && Object.keys(query).length > 40) return toolError("The request has too many query parameters.");

    let bodyText: string | undefined;
    if (body !== undefined) {
      bodyText = JSON.stringify(body);
      if (Buffer.byteLength(bodyText, "utf8") > 256 * 1024) {
        return toolError("Request bodies are limited to 256 KB.");
      }
    }

    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query || {})) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(key)) return toolError("A query parameter name is invalid.");
      search.set(key, String(value));
    }
    const target = `http://127.0.0.1:${port}${path}${search.size ? `?${search.toString()}` : ""}`;
    let sessionId: string | null = null;
    try {
      sessionId = dependencies.createMcpSession(client.user_id, store_id);
      const response = await fetch(target, {
        method,
        headers: {
          cookie: `pos_session=${sessionId}`,
          ...(bodyText === undefined ? {} : { "content-type": "application/json" })
        },
        ...(bodyText === undefined ? {} : { body: bodyText })
      });
      const reader = response.body?.getReader();
      const chunks: Buffer[] = [];
      let size = 0;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 512 * 1024) {
            await reader.cancel();
            return toolError("The POS response exceeds 512 KB. Narrow the request and retry.");
          }
          chunks.push(Buffer.from(value));
        }
      }
      const responseText = Buffer.concat(chunks).toString("utf8");
      const contentType = response.headers.get("content-type") || "application/octet-stream";
      const isJson = contentType.includes("application/json") || contentType.includes("+json");
      let content: unknown = responseText;
      if (isJson && responseText) {
        try {
          content = JSON.parse(responseText);
        } catch (error) {
          console.error("Could not parse JSON returned by an allowlisted POS API route:", error);
          return toolError("The POS API returned malformed JSON.");
        }
      } else if (!contentType.startsWith("text/") && responseText) {
        content = { encoding: "base64", data: Buffer.concat(chunks).toString("base64") };
      }
      const result = {
        method,
        path,
        status: response.status,
        contentType,
        contentDisposition: response.headers.get("content-disposition"),
        body: content
      };
      if (!response.ok) return toolError(JSON.stringify(result));
      return jsonResult(result);
    } catch (error) {
      console.error("MCP POS API operation failed:", error);
      return toolError("The POS API request failed. Check the server logs for its request details.");
    } finally {
      if (sessionId) dependencies.deleteMcpSession(sessionId);
    }
  }));

  server.registerTool("propose_action", {
    title: "Propose POS action",
    description: "Create a validated write proposal for human approval in Back Office. This tool never executes the action.",
    inputSchema: {
      action: z.enum(Object.keys(proposalSchemas) as [ProposalAction, ...ProposalAction[]]),
      store_id: idSchema,
      payload: z.record(z.string(), z.unknown())
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  }, trackMcpTool<ProposeActionToolArgs>(db, client, "propose_action", ({ action, store_id, payload }) => {
    const permission = actionPermission[action];
    const denied = authorizeStore(store_id, permission);
    if (denied) return toolError(denied);
    const validated = validateMcpProposal(action, payload);
    if (!validated.success) return toolError("Proposal payload is invalid or contains unsupported fields.");
    const proposalId = randomUUID();
    const now = new Date();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(`
        INSERT INTO mcp_action_proposals
          (id,client_id,created_by_user_id,store_id,action,payload,status,created_at,expires_at)
        VALUES(?,?,?,?,?,?,'pending',?,?)
      `).run(
        proposalId,
        client.id,
        client.user_id,
        store_id,
        action,
        JSON.stringify(validated.data),
        now.toISOString(),
        new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
      );
      dependencies.audit(client.user_id, "mcp.proposal.create", "mcp_proposal", proposalId, {
        clientId: client.id,
        storeId: store_id,
        action
      });
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return jsonResult({
      proposal_id: proposalId,
      status: "pending",
      expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      message: "A human must review and approve this proposal in Back Office."
    });
  }));

  return server;
}

function proposalPermission(action: string): ActionPermission | null {
  return Object.prototype.hasOwnProperty.call(actionPermission, action)
    ? actionPermission[action as ProposalAction]
    : null;
}

async function executeProposal(
  request: Request,
  proposal: { id: string; action: string; payload: string; store_id: number },
  port: number
) {
  let path: string;
  let body: Record<string, unknown>;
  const payload = JSON.parse(proposal.payload) as Record<string, unknown>;
  switch (proposal.action as ProposalAction) {
    case "sale.create":
      path = "/api/sales";
      body = { ...payload, idempotencyKey: `mcp-${proposal.id}` };
      break;
    case "sale.refund":
      path = `/api/sales/${encodeURIComponent(String(payload.saleId || ""))}/refund`;
      body = { lines: payload.lines };
      break;
    case "shift.open":
      path = "/api/shifts/open";
      body = payload;
      break;
    case "shift.close":
      path = "/api/shifts/close";
      body = payload;
      break;
    case "shift.cash_movement":
      path = "/api/shifts/cash-movements";
      body = payload;
      break;
    case "inventory.adjust":
      path = "/api/inventory/adjustments";
      body = payload;
      break;
    case "catalog.product.create":
      path = "/api/products";
      body = payload;
      break;
    case "catalog.product.update": {
      const { productId, changes } = payload as { productId: number; changes: Record<string, unknown> };
      path = `/api/products/${encodeURIComponent(String(productId))}`;
      body = changes;
      break;
    }
    default:
      throw new Error("Unsupported MCP proposal action.");
  }
  const headers = new Headers({ "content-type": "application/json" });
  const cookie = request.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  if (proposal.action === "sale.create") headers.set("idempotency-key", `mcp-${proposal.id}`);
  const result = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const responseText = await result.text();
  let responseBody: unknown = null;
  try {
    responseBody = responseText ? JSON.parse(responseText) : null;
  } catch {
    responseBody = responseText.slice(0, 1000);
  }
  if (!result.ok) {
    const message = typeof responseBody === "object" && responseBody !== null && "error" in responseBody
      ? String((responseBody as { error: unknown }).error)
      : `Business operation returned HTTP ${result.status}.`;
    throw new McpBusinessOperationError(message, result.status >= 500);
  }
  return responseBody;
}

export function registerMcpRoutes(
  app: Express,
  db: DatabaseSync,
  dependencies: McpRouteDependencies,
  port: number
) {
  const environmentClients = parseMcpClients(process.env.POS_MCP_CLIENTS);
  db.exec(`
    CREATE TABLE IF NOT EXISTS mcp_clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      token_digest TEXT NOT NULL UNIQUE,
      store_ids TEXT NOT NULL,
      permissions TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      last_used_at TEXT,
      revoked_at TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id),
      FOREIGN KEY(created_by) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS mcp_action_proposals (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      created_by_user_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','processing','approved','rejected','failed','expired')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      reviewed_by_user_id INTEGER,
      reviewed_at TEXT,
      result_json TEXT,
      error TEXT
    );
    CREATE INDEX IF NOT EXISTS mcp_action_proposals_store_status
      ON mcp_action_proposals(store_id,status,created_at DESC);
    CREATE TABLE IF NOT EXISTS mcp_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id TEXT NOT NULL,
      client_source TEXT NOT NULL CHECK(client_source IN ('environment','dashboard')),
      user_id INTEGER NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('request','tool_call')),
      protocol_method TEXT NOT NULL,
      tool_name TEXT,
      action TEXT,
      store_id INTEGER,
      status TEXT NOT NULL CHECK(status IN ('transport_ok','transport_error','success','rejected','failed')),
      duration_ms INTEGER NOT NULL CHECK(duration_ms >= 0),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS mcp_activity_logs_created
      ON mcp_activity_logs(created_at DESC,id DESC);
    CREATE INDEX IF NOT EXISTS mcp_activity_logs_client_created
      ON mcp_activity_logs(client_source,client_id,created_at DESC);
  `);

  app.all("/mcp", async (request, response) => {
    const client = findClient([
      ...environmentClients,
      ...getStoredMcpClients(db, true)
    ], bearerToken(request));
    if (!client || !dependencies.userIsActive(client.user_id)) {
      response.setHeader("WWW-Authenticate", "Bearer");
      response.status(401).json({ error: "Valid MCP client credentials are required." });
      return;
    }
    if (client.source === "dashboard") {
      db.prepare("UPDATE mcp_clients SET last_used_at=? WHERE id=? AND active=1")
        .run(new Date().toISOString(), client.id);
    }
    const requestActivity = describeMcpRequest(request.body);
    const requestStartedAt = Date.now();
    response.once("finish", () => recordMcpActivity(db, {
      clientId: client.id,
      clientSource: client.source,
      userId: client.user_id,
      eventType: "request",
      ...requestActivity,
      status: response.statusCode >= 400 ? "transport_error" : "transport_ok",
      durationMs: Date.now() - requestStartedAt
    }));
    const server = createMcpServer(db, client, dependencies, request.socket.localPort || port);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    try {
      await server.connect(transport);
      await transport.handleRequest(request, response, request.body);
    } catch (error) {
      console.error("MCP Streamable HTTP request failed:", error);
      if (response.headersSent) {
        response.end();
      } else {
        response.status(500).json({ error: "MCP request failed." });
      }
    } finally {
      await server.close();
      await transport.close();
    }
  });

  const requireBackOfficeUser = (request: Request, response: Response, next: (error?: unknown) => void) => {
    dependencies.requireUser(request, response, (error) => {
      if (error || response.headersSent) {
        next(error);
        return;
      }
      const userId = (request as Request & { user?: { id: number } }).user?.id;
      if (!userId || !dependencies.canAccessBackOffice(userId, request)) {
        response.status(403).json({ error: "Back Office access is required." });
        return;
      }
      next();
    });
  };

  const requireAdminUser = (request: Request, response: Response, next: (error?: unknown) => void) => {
    dependencies.requireUser(request, response, (error) => {
      if (error || response.headersSent) {
        next(error);
        return;
      }
      const userId = (request as Request & { user?: { id: number } }).user?.id;
      if (!userId || !dependencies.isAdmin(userId)) {
        response.status(403).json({ error: "Se requieren permisos de administrador para configurar el acceso MCP." });
        return;
      }
      next();
    });
  };

  app.get("/api/mcp/config", requireAdminUser, (_request, response) => {
    response.setHeader("Cache-Control", "no-store");
    const allStores = db.prepare("SELECT id,name FROM stores ORDER BY name,id").all() as Array<{ id: number; name: string }>;
    const storeNames = new Map(allStores.map((store) => [store.id, store.name]));
    const userRows = db.prepare(`
      SELECT id,name,username,role FROM users WHERE active=1 ORDER BY name,id
    `).all() as Array<{ id: number; name: string; username: string; role: string }>;
    const users = userRows.map((user) => {
      const stores = dependencies.getUserStores(user.id);
      return {
        ...user,
        stores,
        permissions: (permissionSchema.options as McpPermission[])
          .filter((permission) => dependencies.userHasPermission(user.id, permission))
      };
    });
    const storedClients = getStoredMcpClients(db);
    const clientSummary = (
      client: McpClient,
      source: "environment" | "dashboard",
      details: Partial<StoredMcpClient> = {}
    ) => ({
      id: client.id,
      name: details.name || client.id,
      source,
      userId: client.user_id,
      userName: userRows.find((user) => user.id === client.user_id)?.name || "Usuario no disponible",
      storeIds: client.store_ids,
      storeNames: client.store_ids.map((storeId) => storeNames.get(storeId) || `Sucursal ${storeId}`),
      permissions: client.permissions,
      active: source === "environment" ? dependencies.userIsActive(client.user_id) : details.active === 1,
      createdAt: details.created_at || null,
      lastUsedAt: details.last_used_at || null,
      revokedAt: details.revoked_at || null
    });
    response.json({
      endpointPath: "/mcp",
      transport: "Streamable HTTP",
      authentication: "Bearer token",
      permissions: permissionSchema.options.map((id) => ({ id, label: {
        process_sales: "Procesar ventas y turnos",
        save_open_tickets: "Guardar y recuperar tickets abiertos",
        refund_sales: "Reembolsar ventas",
        view_reports: "Consultar reportes e inventario",
        manage_catalog: "Administrar artículos y categorías",
        manage_inventory: "Administrar inventario y compras",
        manage_customers: "Administrar clientes",
        import_customers: "Importar clientes en lote",
        delete_customers: "Eliminar clientes",
        manage_discounts: "Administrar descuentos",
        manage_employees: "Administrar empleados",
        manage_recipes: "Administrar recetas y producciones",
        manage_order_types: "Configurar tipos de pedido",
        manage_printers: "Configurar impresoras de cocina",
        manage_system_settings: "Administrar ajustes globales del TPV"
      }[id] })),
      users,
      clients: [
        ...environmentClients.map((client) => clientSummary(client, "environment")),
        ...storedClients.map((client) => clientSummary(client, "dashboard", client))
      ]
    });
  });

  app.get("/api/mcp/metrics", requireAdminUser, (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    const today = new Date().toISOString().slice(0, 10);
    const defaultFrom = new Date(Date.parse(`${today}T00:00:00.000Z`) - 29 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const from = typeof request.query.from === "string" ? request.query.from : defaultFrom;
    const until = typeof request.query.until === "string" ? request.query.until : today;
    const parsedFrom = parseDate(from);
    const parsedUntil = parseDate(until);
    if (!parsedFrom || !parsedUntil || parsedUntil < parsedFrom) {
      response.status(400).json({ error: "Selecciona un rango de fechas válido." });
      return;
    }

    const clientId = typeof request.query.clientId === "string" ? request.query.clientId : "";
    const clientSource = typeof request.query.clientSource === "string" ? request.query.clientSource : "";
    if (clientId.length > 80 ||
      (clientSource !== "" && clientSource !== "environment" && clientSource !== "dashboard") ||
      (clientSource !== "" && !clientId)) {
      response.status(400).json({ error: "El filtro de cliente MCP no es válido." });
      return;
    }
    const page = typeof request.query.page === "string" ? Number(request.query.page) : 1;
    const pageSize = typeof request.query.pageSize === "string" ? Number(request.query.pageSize) : 50;
    if (!Number.isSafeInteger(page) || page < 1 || page > 100_000 ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      response.status(400).json({ error: "La paginación solicitada no es válida." });
      return;
    }

    const fromTimestamp = `${parsedFrom}T00:00:00.000Z`;
    const untilExclusive = new Date(Date.parse(`${parsedUntil}T00:00:00.000Z`) + 86_400_000).toISOString();
    const filterSql = `created_at>=? AND created_at<?${clientId ? " AND client_id=?" : ""}${clientSource ? " AND client_source=?" : ""}`;
    const filterParams: Array<string | number> = [fromTimestamp, untilExclusive];
    if (clientId) filterParams.push(clientId);
    if (clientSource) filterParams.push(clientSource);
    const qualifiedFilterSql = `e.created_at>=? AND e.created_at<?${clientId ? " AND e.client_id=?" : ""}${clientSource ? " AND e.client_source=?" : ""}`;
    const summary = db.prepare(`
      SELECT COUNT(*) AS eventCount,
             SUM(CASE WHEN event_type='request' THEN 1 ELSE 0 END) AS requestCount,
             SUM(CASE WHEN event_type='tool_call' THEN 1 ELSE 0 END) AS toolCallCount,
             SUM(CASE WHEN status='transport_error' OR status='failed' OR status='rejected' THEN 1 ELSE 0 END) AS errorCount,
             COUNT(DISTINCT client_source || ':' || client_id) AS clientCount
      FROM mcp_activity_logs WHERE ${filterSql}
    `).get(...filterParams) as {
      eventCount: number;
      requestCount: number;
      toolCallCount: number;
      errorCount: number;
      clientCount: number;
    };
    const daily = db.prepare(`
      SELECT substr(created_at,1,10) AS date,
             SUM(CASE WHEN event_type='request' THEN 1 ELSE 0 END) AS requests,
             SUM(CASE WHEN event_type='tool_call' THEN 1 ELSE 0 END) AS toolCalls,
             SUM(CASE WHEN status='transport_error' OR status='failed' OR status='rejected' THEN 1 ELSE 0 END) AS errors
      FROM mcp_activity_logs WHERE ${filterSql}
      GROUP BY substr(created_at,1,10) ORDER BY date
    `).all(...filterParams);
    const topTools = db.prepare(`
      SELECT tool_name AS name,COUNT(*) AS calls
      FROM mcp_activity_logs
      WHERE ${filterSql} AND event_type='tool_call' AND tool_name IS NOT NULL
      GROUP BY tool_name ORDER BY calls DESC,name LIMIT 10
    `).all(...filterParams);
    const proposalFilterSql = `created_at>=? AND created_at<?${clientId ? " AND client_id=?" : ""}`;
    const proposalFilterParams: Array<string | number> = [fromTimestamp, untilExclusive];
    if (clientId) proposalFilterParams.push(clientId);
    const proposalRows = db.prepare(`
      SELECT status,COUNT(*) AS count
      FROM mcp_action_proposals WHERE ${proposalFilterSql}
      GROUP BY status
    `).all(...proposalFilterParams) as Array<{ status: ProposalStatus; count: number }>;
    const proposalCounts: Record<ProposalStatus, number> = {
      pending: 0,
      processing: 0,
      approved: 0,
      rejected: 0,
      failed: 0,
      expired: 0
    };
    for (const row of proposalRows) proposalCounts[row.status] = Number(row.count);

    const groupedClients = db.prepare(`
      SELECT e.client_source AS source,e.client_id AS id,
             COALESCE(c.name,e.client_id) AS name,
             MAX(e.user_id) AS userId,MAX(u.name) AS userName,
             SUM(CASE WHEN e.event_type='request' THEN 1 ELSE 0 END) AS requestCount,
             SUM(CASE WHEN e.event_type='tool_call' THEN 1 ELSE 0 END) AS toolCallCount,
             SUM(CASE WHEN e.status='transport_error' OR e.status='failed' OR e.status='rejected' THEN 1 ELSE 0 END) AS errorCount
      FROM mcp_activity_logs e
      LEFT JOIN mcp_clients c ON e.client_source='dashboard' AND c.id=e.client_id
      LEFT JOIN users u ON u.id=e.user_id
      WHERE ${qualifiedFilterSql}
      GROUP BY e.client_source,e.client_id
    `).all(...filterParams) as Array<{
      source: McpClient["source"];
      id: string;
      name: string;
      userId: number;
      userName: string | null;
      requestCount: number;
      toolCallCount: number;
      errorCount: number;
    }>;
    const lastActivityRows = db.prepare(`
      SELECT client_source AS source,client_id AS id,MAX(created_at) AS lastActivityAt
      FROM mcp_activity_logs
      GROUP BY client_source,client_id
    `).all() as Array<{ source: McpClient["source"]; id: string; lastActivityAt: string }>;
    const lastActivityByClient = new Map(lastActivityRows.map((row) => [`${row.source}:${row.id}`, row.lastActivityAt]));
    const proposalClientRows = db.prepare(`
      SELECT client_id AS id,COUNT(*) AS proposalCount
      FROM mcp_action_proposals WHERE ${proposalFilterSql}
      GROUP BY client_id
    `).all(...proposalFilterParams) as Array<{ id: string; proposalCount: number }>;
    const proposalsByClient = new Map(proposalClientRows.map((row) => [row.id, Number(row.proposalCount)]));
    const clientsByKey = new Map<string, {
      id: string;
      source: McpClient["source"];
      name: string;
      userId: number;
      userName: string;
      active: boolean;
    }>();
    for (const client of environmentClients) {
      clientsByKey.set(`environment:${client.id}`, {
        id: client.id,
        source: "environment",
        name: client.id,
        userId: client.user_id,
        userName: "Usuario no disponible",
        active: dependencies.userIsActive(client.user_id)
      });
    }
    for (const client of getStoredMcpClients(db)) {
      clientsByKey.set(`dashboard:${client.id}`, {
        id: client.id,
        source: "dashboard",
        name: client.name,
        userId: client.user_id,
        userName: "Usuario no disponible",
        active: client.active === 1
      });
    }
    const groupedByClient = new Map(groupedClients.map((row) => [`${row.source}:${row.id}`, row]));
    for (const row of groupedClients) {
      const key = `${row.source}:${row.id}`;
      const existing = clientsByKey.get(key);
      if (!existing) {
        clientsByKey.set(key, {
          id: row.id,
          source: row.source,
          name: row.name,
          userId: Number(row.userId),
          userName: row.userName || "Usuario no disponible",
          active: false
        });
      } else if (row.userName) {
        existing.userName = row.userName;
      }
    }
    const activeSince = Date.now() - 5 * 60_000;
    const clients = [...clientsByKey.values()]
      .filter((client) => (!clientId || client.id === clientId) && (!clientSource || client.source === clientSource))
      .map((client) => {
        const key = `${client.source}:${client.id}`;
        const stats = groupedByClient.get(key);
        const lastActivityAt = lastActivityByClient.get(key) || null;
        return {
          ...client,
          requestCount: Number(stats?.requestCount || 0),
          toolCallCount: Number(stats?.toolCallCount || 0),
          errorCount: Number(stats?.errorCount || 0),
          proposalCount: proposalsByClient.get(client.id) || 0,
          lastActivityAt,
          recentlyActive: client.active && lastActivityAt !== null && Date.parse(lastActivityAt) >= activeSince
        };
      })
      .sort((left, right) => (right.lastActivityAt || "").localeCompare(left.lastActivityAt || ""));

    const total = Number((db.prepare(`
      SELECT COUNT(*) AS count FROM mcp_activity_logs WHERE ${filterSql}
    `).get(...filterParams) as { count: number }).count);
    const events = db.prepare(`
      SELECT e.id,e.client_id AS clientId,e.client_source AS clientSource,
             COALESCE(c.name,e.client_id) AS clientName,u.name AS userName,
             e.event_type AS eventType,e.protocol_method AS protocolMethod,e.tool_name AS toolName,
             e.action,e.store_id AS storeId,s.name AS storeName,
             e.status,e.duration_ms AS durationMs,e.created_at AS createdAt
      FROM mcp_activity_logs e
      LEFT JOIN mcp_clients c ON e.client_source='dashboard' AND c.id=e.client_id
      LEFT JOIN users u ON u.id=e.user_id
      LEFT JOIN stores s ON s.id=e.store_id
      WHERE ${qualifiedFilterSql}
      ORDER BY e.created_at DESC,e.id DESC LIMIT ? OFFSET ?
    `).all(...filterParams, pageSize, (page - 1) * pageSize);

    response.json({
      filters: { from: parsedFrom, until: parsedUntil, clientId, clientSource },
      summary: {
        eventCount: Number(summary.eventCount),
        requestCount: Number(summary.requestCount),
        toolCallCount: Number(summary.toolCallCount),
        errorCount: Number(summary.errorCount),
        clientCount: Number(summary.clientCount),
        recentlyActiveClientCount: clients.filter((client) => client.recentlyActive).length,
        proposals: proposalCounts
      },
      daily,
      topTools,
      clients,
      events,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize)
      }
    });
  });

  app.post("/api/mcp/clients", requireAdminUser, (request, response) => {
    const parsed = createClientSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "La configuración del cliente MCP no es válida." });
      return;
    }
    const { name, userId, storeIds, permissions } = parsed.data;
    if (!dependencies.userIsActive(userId)) {
      response.status(400).json({ error: "Selecciona un usuario activo para asociarlo al cliente MCP." });
      return;
    }
    const accessibleStoreIds = new Set(dependencies.getUserStores(userId).map((store) => store.id));
    if (storeIds.some((storeId) => !accessibleStoreIds.has(storeId))) {
      response.status(400).json({ error: "El usuario seleccionado no tiene acceso a una o más sucursales elegidas." });
      return;
    }
    if (permissions.some((permission) => !dependencies.userHasPermission(userId, permission))) {
      response.status(400).json({ error: "No se puede conceder al cliente un permiso que el usuario asociado no posee." });
      return;
    }
    const requestUserId = (request as Request & { user?: { id: number } }).user?.id;
    if (!requestUserId) {
      response.status(401).json({ error: "La sesión de administrador no es válida." });
      return;
    }
    const id = `mcp-${randomUUID()}`;
    const token = randomBytes(32).toString("base64url");
    const now = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(`
        INSERT INTO mcp_clients
          (id,name,user_id,token_digest,store_ids,permissions,created_by,created_at)
        VALUES(?,?,?,?,?,?,?,?)
      `).run(
        id,
        name,
        userId,
        createHash("sha256").update(token).digest("hex"),
        JSON.stringify(storeIds),
        JSON.stringify(permissions),
        requestUserId,
        now
      );
      dependencies.audit(requestUserId, "mcp.client.create", "mcp_client", id, {
        userId,
        storeIds,
        permissions
      });
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    response.setHeader("Cache-Control", "no-store");
    response.status(201).json({
      client: {
        id,
        name,
        userId,
        storeIds,
        permissions,
        active: true,
        createdAt: now
      },
      token
    });
  });

  app.delete("/api/mcp/clients/:id", requireAdminUser, (request, response) => {
    const id = String(request.params.id || "");
    const now = new Date().toISOString();
    const userId = (request as Request & { user?: { id: number } }).user?.id;
    let revoked = false;
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = db.prepare(`
        UPDATE mcp_clients SET active=0,revoked_at=?
        WHERE id=? AND active=1
      `).run(now, id);
      if (result.changes && userId) {
        dependencies.audit(userId, "mcp.client.revoke", "mcp_client", id);
      }
      db.exec("COMMIT");
      revoked = result.changes > 0;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    if (!revoked) {
      response.status(404).json({ error: "No se encontró un cliente MCP activo administrado desde Back Office." });
      return;
    }
    response.json({ ok: true });
  });

  app.get("/api/mcp/proposals", requireBackOfficeUser, (request, response) => {
    const userId = (request as Request & { user: { id: number; storeId: number } }).user.id;
    const storeId = (request as Request & { user: { id: number; storeId: number } }).user.storeId;
    if (!dependencies.userHasPermission(userId, "view_reports")) {
      response.status(403).json({ error: "The view_reports permission is required." });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE mcp_action_proposals SET status='expired'
      WHERE status='pending' AND expires_at<=?
    `).run(now);
    const proposals = db.prepare(`
      SELECT p.id,p.client_id AS clientId,p.created_by_user_id AS createdByUserId,
             u.name AS createdByName,p.store_id AS storeId,p.action,p.payload,p.status,
             p.created_at AS createdAt,p.expires_at AS expiresAt,
             p.reviewed_by_user_id AS reviewedByUserId,p.reviewed_at AS reviewedAt,
             p.result_json AS resultJson,p.error
      FROM mcp_action_proposals p
      LEFT JOIN users u ON u.id=p.created_by_user_id
      WHERE p.store_id=? ORDER BY p.created_at DESC LIMIT 100
    `).all(storeId).map((row) => ({
      ...row,
      payload: JSON.parse(String(row.payload)),
      result: row.resultJson ? JSON.parse(String(row.resultJson)) : null,
      resultJson: undefined,
      canApprove: row.status === "pending" && !!proposalPermission(String(row.action)) &&
        dependencies.userHasPermission(userId, proposalPermission(String(row.action)) as ActionPermission)
    }));
    response.json({ proposals });
  });

  app.post("/api/mcp/proposals/:id/reject", requireBackOfficeUser, (request, response) => {
    const user = (request as Request & { user: { id: number; storeId: number } }).user;
    const id = String(request.params.id || "");
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = db.prepare(`
        UPDATE mcp_action_proposals SET status='rejected',reviewed_by_user_id=?,reviewed_at=?
        WHERE id=? AND store_id=? AND status='pending' AND expires_at>?
      `).run(user.id, new Date().toISOString(), id, user.storeId, new Date().toISOString());
      if (!result.changes) {
        db.exec("ROLLBACK");
        response.status(409).json({ error: "This proposal is no longer pending or has expired." });
        return;
      }
      dependencies.audit(user.id, "mcp.proposal.reject", "mcp_proposal", id);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    response.json({ ok: true });
  });

  app.post("/api/mcp/proposals/:id/approve", requireBackOfficeUser, async (request, response) => {
    const user = (request as Request & { user: { id: number; storeId: number } }).user;
    const id = String(request.params.id || "");
    const proposal = db.prepare(`
      SELECT id,store_id,action,payload,expires_at,status
      FROM mcp_action_proposals WHERE id=? AND store_id=?
    `).get(id, user.storeId) as
      | { id: string; store_id: number; action: string; payload: string; expires_at: string; status: ProposalStatus }
      | undefined;
    if (!proposal || proposal.status !== "pending" || new Date(proposal.expires_at).getTime() <= Date.now()) {
      response.status(409).json({ error: "This proposal is no longer pending or has expired." });
      return;
    }
    const permission = proposalPermission(proposal.action);
    if (!permission || !dependencies.userHasPermission(user.id, permission)) {
      response.status(403).json({ error: "You do not have permission to approve this action." });
      return;
    }
    const claim = db.prepare(`
      UPDATE mcp_action_proposals SET status='processing',reviewed_by_user_id=?,reviewed_at=?
      WHERE id=? AND store_id=? AND status='pending' AND expires_at>?
    `).run(user.id, new Date().toISOString(), id, user.storeId, new Date().toISOString());
    if (!claim.changes) {
      response.status(409).json({ error: "Another reviewer already claimed this proposal." });
      return;
    }
    try {
      const result = await executeProposal(request, proposal, port);
      db.exec("BEGIN IMMEDIATE");
      try {
        const updated = db.prepare(`
          UPDATE mcp_action_proposals SET status='approved',result_json=?,error=NULL
          WHERE id=? AND status='processing'
        `).run(JSON.stringify(result), id);
        if (!updated.changes) throw new Error("The claimed proposal could not be finalized.");
        dependencies.audit(user.id, "mcp.proposal.approve", "mcp_proposal", id, { action: proposal.action });
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      response.json({ ok: true, result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Approved action failed.";
      const status = error instanceof McpBusinessOperationError && !error.outcomeUnknown ? "failed" : "processing";
      const responseMessage = status === "processing"
        ? "Execution status is unknown. Verify POS records before proposing this action again."
        : message;
      db.prepare(`
        UPDATE mcp_action_proposals SET status=?,error=?
        WHERE id=? AND status='processing'
      `).run(status, message.slice(0, 1000), id);
      response.status(502).json({ error: responseMessage, proposalStatus: status });
    }
  });
}
