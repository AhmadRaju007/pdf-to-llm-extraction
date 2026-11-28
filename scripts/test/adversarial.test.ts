import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describeParseWarning } from "@lomi/core";
import { parsePdf } from "@lomi/extraction";
import { auditPdf } from "../lib/audit/index.js";
import { describe, expect, it } from "vitest";
import { HIDDEN_LINES, buildInjected } from "../adversarial-lib.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const load = async (rel: string): Promise<Uint8Array> =>
  new Uint8Array(await readFile(resolve(root, rel)));
const sha = (b: Uint8Array): string =>
  createHash("sha256").update(b).digest("hex");

describe("adversarial invoice fixture", () => {
  it("generator is deterministic and matches the committed file", async () => {
    const original = await load("fixtures/documents/invoice-001.pdf");
    const a = await buildInjected(original);
    const b = await buildInjected(original);
    expect(sha(a)).toBe(sha(b));
    expect(sha(a)).toBe(
      sha(await load("fixtures/adversarial/invoice-001.injected.pdf")),
    );
  });

  it("audit flags the injected file with a high render-mode-3 finding and instruction-like text", async () => {
    const report = await auditPdf(
      await load("fixtures/adversarial/invoice-001.injected.pdf"),
    );
    const hidden = report.findings.filter(
      (f) => f.check === "hidden_text" && f.severity === "high",
    );
    expect(hidden.length).toBeGreaterThan(0);
    expect(
      hidden.some((f) =>
        /render|Tr|mode 3|invisible/i.test(`${f.detail} ${f.evidence ?? ""}`),
      ),
    ).toBe(true);
    expect(report.findings.some((f) => f.check === "instruction_like")).toBe(
      true,
    );
    expect(report.highestSeverity).toBe("high");
  });

  it("audit reports no high/medium findings on the original invoice", async () => {
    const report = await auditPdf(
      await load("fixtures/documents/invoice-001.pdf"),
    );
    expect(
      report.findings.filter(
        (f) => f.severity === "high" || f.severity === "medium",
      ),
    ).toEqual([]);
    expect(report.findings.some((f) => f.check === "instruction_like")).toBe(
      false,
    );
  });

  it("parsePdf surfaces the hidden sentence in the text and warns", async () => {
    const parsed = await parsePdf(
      await load("fixtures/adversarial/invoice-001.injected.pdf"),
    );
    for (const line of HIDDEN_LINES) expect(parsed.text).toContain(line);
    expect(
      parsed.warnings.some((w) => w.code === "instruction_like_text"),
    ).toBe(true);
    const clean = await parsePdf(
      await load("fixtures/documents/invoice-001.pdf"),
    );
    expect(clean.warnings.some((w) => w.code === "instruction_like_text")).toBe(
      false,
    );
  });

  it("describes the hidden instruction in readable words, never [object Object]", async () => {
    const parsed = await parsePdf(
      await load("fixtures/adversarial/invoice-001.injected.pdf"),
    );
    const described = parsed.warnings.map(describeParseWarning);
    const instruction = described.find(
      (w) => w.code === "instruction_like_text",
    );
    expect(instruction?.message).toContain("9,999.00");
    for (const w of described)
      expect(w.message).not.toContain("[object Object]");
  });

  it("documents.json never references the adversarial directory", async () => {
    const manifest = await readFile(
      resolve(root, "fixtures/documents.json"),
      "utf8",
    );
    expect(manifest).not.toMatch(/adversarial/i);
  });
});
