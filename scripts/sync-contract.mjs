#!/usr/bin/env node
/**
 * Contract gate: fails the build before tsc if the operations manifest is
 * malformed or any contract op lacks a handler. The contract is the single
 * source of truth for registered MCP tools.
 */
import { readFileSync } from "node:fs";

const contractPath = new URL(
  "../contracts/tubealfred-mvp-youtube-operations.v1.json",
  import.meta.url
);
const handlersPath = new URL("../src/handlers.ts", import.meta.url);

function fail(msg) {
  console.error(`contract check FAILED: ${msg}`);
  process.exit(1);
}

let contract;
try {
  contract = JSON.parse(readFileSync(contractPath, "utf8"));
} catch (err) {
  fail(`contract is not valid JSON: ${err}`);
}

if (!Array.isArray(contract.operations) || contract.operations.length === 0) {
  fail("contract.operations must be a non-empty array");
}
if (contract.operation_count !== contract.operations.length) {
  fail(
    `operation_count (${contract.operation_count}) != operations.length (${contract.operations.length})`
  );
}

const ids = new Set();
const publicNames = new Set();
for (const op of contract.operations) {
  for (const field of ["id", "method", "path", "summary", "mcp"]) {
    if (op[field] === undefined) fail(`op missing field "${field}"`);
  }
  if (ids.has(op.id)) fail(`duplicate operation id "${op.id}"`);
  ids.add(op.id);
  if (!/^youtube_[a-z_]+$/.test(op.mcp.name)) {
    fail(`op "${op.id}" has bad mcp name "${op.mcp.name}"`);
  }
  if (op.mcp.public && publicNames.has(op.mcp.name)) {
    fail(`duplicate public MCP tool name "${op.mcp.name}"`);
  }
  publicNames.add(op.mcp.name);
  for (const p of op.parameters ?? []) {
    if (!p.name || typeof p.required !== "boolean") {
      fail(`op "${op.id}" has a malformed parameter`);
    }
  }
}

const handlers = readFileSync(handlersPath, "utf8");
for (const op of contract.operations) {
  const supported = op.mcp.public || !(op.note && op.note.startsWith("unbacked"));
  if (!supported) continue; // documented parity gap (REST 501)
  const keyRe = new RegExp(`(?:^|[\\s,{])${op.id}\\s*:`, "m");
  if (!keyRe.test(handlers)) {
    fail(`op "${op.id}" has no handler in src/handlers.ts`);
  }
}

console.log(
  `contract check OK: ${contract.operations.length} operations, ${
    contract.operations.filter((o) => o.mcp.public).length
  } public MCP tools`
);
