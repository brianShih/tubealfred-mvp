#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerContractTools } from "./tools.js";

const NAME = "tubealfred-mvp";
const VERSION = "0.1.0";

const server = new McpServer({ name: NAME, version: VERSION });
const ops = registerContractTools(server);
await server.connect(new StdioServerTransport());
console.error(
  `${NAME} ${VERSION} ready: ${ops.length} operations from contract (keyless, self-hosted)`
);
