import { readFileSync } from "node:fs";

export interface ContractParam {
  name: string;
  in: string;
  required: boolean;
  /** When set, this parameter is an accepted alias of another parameter. */
  aliasOf?: string;
  schema: {
    type: string;
    description?: string;
    enum?: string[];
    nullable?: boolean;
    items?: string;
    minItems?: number;
    maxItems?: number;
  };
}

export interface ContractOp {
  id: string;
  method: string;
  path: string;
  summary: string;
  credit_cost?: string;
  deprecated?: boolean;
  parameters?: ContractParam[];
  mcp: { name: string; title: string; public: boolean };
  clients?: Record<string, unknown>;
  note?: string;
}

export interface Contract {
  contract_name: string;
  schema_version: number;
  manifest_version: string;
  api: { title: string; version: string; base_path: string; note?: string };
  operation_count: number;
  operations: ContractOp[];
}

export function loadContract(): Contract {
  const file = new URL("../contracts/tubealfred-mvp-youtube-operations.v1.json", import.meta.url);
  return JSON.parse(readFileSync(file, "utf8")) as Contract;
}
