/**
 * Multi-tenant credit wallet — simple JSON ledger, zero dependencies.
 * Plans mirror the reference product: free 50/month, plus 5,000, pro 12,000.
 */

import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const PLANS: Record<string, number> = { free: 50, plus: 5000, pro: 12000 };
const USAGE_CAP = 5000;

export interface WalletKey {
  plan: string;
  credits: number;
  monthlyGrant: number;
  createdAt: string;
  lastRefill: string;
}
interface Ledger {
  keys: Record<string, WalletKey>;
  usage: Array<{ ts: string; key: string; op: string; credits: number; ok: boolean }>;
}

const LEDGER_PATH = process.env.TUBEALFRED_MVP_WALLET_PATH
  ? path.resolve(process.env.TUBEALFRED_MVP_WALLET_PATH)
  : path.resolve("data/wallet.json");

let ledger: Ledger | null = null;

function emptyLedger(): Ledger {
  return { keys: {}, usage: [] };
}

function load(): Ledger {
  if (ledger) return ledger;
  try {
    ledger = JSON.parse(readFileSync(LEDGER_PATH, "utf8")) as Ledger;
  } catch {
    ledger = emptyLedger();
  }
  return ledger!;
}

function save(): void {
  mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  const tmp = `${LEDGER_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(ledger, null, 2));
  renameSync(tmp, LEDGER_PATH);
}

function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

/** Create a key for a plan; grants the plan's monthly credits. */
export function createKey(plan = "free", note = ""): { key: string; plan: string; credits: number } {
  const now = new Date().toISOString();
  const grant = PLANS[plan] ?? PLANS.free;
  const key = `ta_mvp_${crypto.randomBytes(24).toString("hex")}`;
  const l = load();
  l.keys[key] = { plan, credits: grant, monthlyGrant: grant, createdAt: now, lastRefill: now };
  saveLedger(l);
  return { key, plan, credits: grant };
}

export function getWalletKey(key: string): WalletKey | null {
  return load().keys[key] ?? null;
}

/** Monthly refill on signup-anniversary month rollover. */
export function refillIfDue(key: string): WalletKey | null {
  const l = load();
  const wk = l.keys[key];
  if (!wk) return null;
  const now = monthOf(new Date().toISOString());
  if (monthOf(wk.lastRefill) !== now) {
    wk.credits = wk.monthlyGrant;
    wk.lastRefill = new Date().toISOString();
    saveLedger(l);
  }
  return wk;
}

export function charge(key: string, credits: number, op: string, ok: boolean): { balance: number; charged: number } {
  const l = load();
  const wk = l.keys[key];
  if (!wk) return { balance: 0, charged: 0 };
  const charged = ok ? Math.max(0, credits) : 0;
  wk.credits = Math.max(0, wk.credits - charged);
  l.usage.push({ ts: new Date().toISOString(), key: redact(key), op, credits: charged, ok });
  if (l.usage.length > USAGE_CAP) l.usage.splice(0, l.usage.length - USAGE_CAP);
  saveLedger(l);
  return { balance: wk.credits, charged };
}

export function balance(key: string): number | null {
  return load().keys[key]?.credits ?? null;
}

export function usageFor(key: string, limit = 20) {
  const red = redact(key);
  return load().usage.filter((u) => u.key === red).slice(-limit);
}

export function keyCount(): number {
  return Object.keys(load().keys).length;
}

function redact(key: string): string {
  return key.length > 12 ? `${key.slice(0, 10)}…${key.slice(-4)}` : key;
}

function saveLedger(l: Ledger): void {
  ledger = l;
  save();
}

/** How a successful operation maps to credits (mirrors reference rules, simplified). */
export function chargeFor(opId: string, data: unknown): number {
  if (opId === "videos_batch" || opId === "channels_batch") {
    const resolved = (data as { resolved?: number })?.resolved;
    return typeof resolved === "number" ? resolved : 1;
  }
  return 1;
}
