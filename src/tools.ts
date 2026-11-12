/** Register every public contract operation as an MCP tool. Contract is the single source of truth. */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { loadContract, type ContractOp, type ContractParam } from "./contract.js";
import { HANDLERS } from "./handlers.js";

function paramToZod(p: ContractParam): z.ZodTypeAny {
  const schema = p.schema ?? { type: "string" };
  let base: z.ZodTypeAny;
  if (schema.enum?.length) {
    base = z.enum(schema.enum as [string, ...string[]]);
  } else {
    switch (schema.type) {
      case "integer":
      case "number":
        base = z.number().int();
        break;
      case "boolean":
        base = z.boolean();
        break;
      case "array": {
        let arr = z.array(z.string());
        if (schema.minItems) arr = arr.min(schema.minItems);
        if (schema.maxItems) arr = arr.max(schema.maxItems);
        base = arr;
        break;
      }
      default:
        base = z.string();
    }
  }
  if (schema.description) base = base.describe(schema.description);
  if (!p.required) base = base.nullish();
  return base;
}

function applyAliases(raw: unknown, aliases: ContractParam[]): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const copy = { ...(raw as Record<string, unknown>) };
  for (const p of aliases) {
    const canon = p.aliasOf as string;
    const current = copy[canon];
    const alt = copy[p.name];
    if ((current == null || current === "") && alt != null && alt !== "") copy[canon] = alt;
  }
  return copy;
}

/**
 * Zod object (so MCP advertises the hosted JSON schema, including `required`).
 * safeParseAsync copies alias fields onto their canonical names first.
 * z.preprocess() is not used: the SDK drops it when building the tool schema.
 */
function buildInputSchema(op: ContractOp): z.ZodObject<z.ZodRawShape> {
  const shape: z.ZodRawShape = {};
  for (const p of op.parameters ?? []) shape[p.name] = paramToZod(p);
  const obj = z.object(shape);
  const aliases = (op.parameters ?? []).filter((p) => p.aliasOf);
  if (!aliases.length) return obj;
  const original = obj.safeParseAsync.bind(obj);
  obj.safeParseAsync = ((data: unknown, params?: unknown) =>
    original(applyAliases(data, aliases), params as never)) as typeof obj.safeParseAsync;
  return obj;
}

export function registerContractTools(server: McpServer): ContractOp[] {
  const contract = loadContract();
  for (const op of contract.operations) {
    if (!op.mcp?.public) continue;
    const opId = op.id;
    const handler = HANDLERS[opId];
    if (!handler) {
      throw new Error(`contract operation "${opId}" has no handler in src/handlers.ts`);
    }
    const register = server.registerTool.bind(server) as (
      name: string,
      config: { title?: string; description?: string; inputSchema?: z.ZodObject<z.ZodRawShape> },
      cb: (args: Record<string, unknown>) => Promise<{
        content: Array<{ type: "text"; text: string }>;
        isError?: boolean;
      }>,
    ) => void;
    register(
      op.mcp.name,
      {
        title: op.mcp.title,
        description: op.summary,
        inputSchema: buildInputSchema(op),
      },
      async (args) => {
        try {
          const data = await handler(args ?? {});
          return {
            content: [{ type: "text" as const, text: JSON.stringify({ ok: true, data }, null, 2) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            content: [{ type: "text" as const, text: JSON.stringify({ ok: false, error: message }) }],
            isError: true,
          };
        }
      },
    );
  }
  return contract.operations;
}
