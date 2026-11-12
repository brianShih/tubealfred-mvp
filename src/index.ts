#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerContractTools } from "./tools.js";

const NAME = "tubealfred-mvp";
const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version as string;

async function runStdio(): Promise<void> {
  const server = new McpServer({ name: NAME, version: VERSION });
  const ops = registerContractTools(server);
  await server.connect(new StdioServerTransport());
  console.error(
    `${NAME} ${VERSION} ready: ${ops.length} operations from contract (keyless, self-hosted)`
  );
}

async function runCli(): Promise<number> {
  const { loadContract } = await import("./contract.js");
  const { HANDLERS } = await import("./handlers.js");
  const contract = loadContract();
  const [, , cmd, ...rest] = process.argv;
  if (!cmd || cmd === "help") {
    console.error("usage: tubealfred-mvp <cli-command|op-id> [--param value …] | serve | help");
    for (const op of contract.operations) {
      const cli = (op.clients as { cli?: string } | undefined)?.cli ?? "";
      console.error(`${op.id.padEnd(30)} ${cli.padEnd(20)} ${op.summary}`);
    }
    return cmd ? 0 : 1;
  }
  if (cmd === "serve") {
    const { startRestServer } = await import("./rest.js");
    await startRestServer();
    return new Promise(() => 0); // serve until killed
  }

  const op = contract.operations.find(
    (o) => o.id === cmd || (o.clients as { cli?: string } | undefined)?.cli === cmd
  );
  if (!op) {
    console.error(`unknown command "${cmd}" — run 'tubealfred-mvp help'`);
    return 1;
  }
  const handler = HANDLERS[op.id];
  if (!handler) {
    console.log(`not backed (upstream constraint): ${op.id} — ${op.note ?? op.summary}`);
    return 1;
  }
  const args: Record<string, unknown> = {};
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith("--")) continue;
    const key = rest[i].slice(2).replace(/^no-/, "");
    let value: unknown = true;
    const inline = rest[i].indexOf("=");
    if (inline > 2) {
      value = rest[i].slice(inline + 1);
    } else if (i + 1 < rest.length && !rest[i + 1].startsWith("--")) {
      value = rest[i + 1];
      i++;
    }
    const existing = args[key];
    if (existing !== undefined) {
      args[key] = Array.isArray(existing) ? [...existing, String(value)] : [existing, String(value)];
    } else {
      args[key] = value;
    }
  }
  const param = Object.values(op.parameters ?? []).find((p) => p.schema?.type === "array");
  if (param && typeof args[param.name] === "string") {
    args[param.name] = String(args[param.name]).split(",").map((s) => s.trim()).filter(Boolean);
  }
  try {
    const data = await handler(args);
    console.log(JSON.stringify({ ok: true, data }, null, 2));
    return 0;
  } catch (err) {
    console.log(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }, null, 2));
    return 1;
  }
}

const [, , firstArg] = process.argv;
if (process.argv.length <= 2 && (!firstArg || firstArg === "help") === false) {
  process.exitCode = await runCli();
} else if (firstArg) {
  process.exitCode = await runCli();
} else {
  await runStdio();
}
