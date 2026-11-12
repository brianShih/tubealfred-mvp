/** Register every public contract operation as an MCP tool. Contract is the single source of truth. */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { loadContract, type ContractOp, type ContractParam } from "./contract.js";
import { HANDLERS } from "./handlers.js";

function paramToZod(p: ContractParam): z.ZodTypeAny {
  let base: z.ZodTypeAny;
  switch (p.schema?.type) {
    case "integer":
    case "number":
      base = z.number();
      break;
    case "boolean":
      base = z.boolean();
      break;
    case "array":
      base = z.array(z.string());
      break;
    default:
      base = z.string();
  }
  const desc = p.schema?.description;
  if (desc) base = base.describe(desc);
  return p.required ? base : base.optional();
}

export function registerContractTools(server: McpServer): ContractOp[] {
  const contract = loadContract();
  for (const op of contract.operations) {
    if (!op.mcp?.public) continue;
    const opId = op.id;
    const inputSchema: Record<string, z.ZodTypeAny> = {};
    for (const p of op.parameters ?? []) inputSchema[p.name] = paramToZod(p);
    const handler = HANDLERS[opId];
    if (!handler) {
      throw new Error(`contract operation "${opId}" has no handler in src/handlers.ts`);
    }
    server.registerTool(
      op.mcp.name,
      { title: op.mcp.title, description: op.summary, inputSchema },
      async (args: Record<string, unknown>) => {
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
      }
    );
  }
  return contract.operations;
}
