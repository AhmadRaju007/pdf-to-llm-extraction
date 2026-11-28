import { createLogger } from "@lomi/logger";
import type { Response } from "express";
import { EventEmitter } from "node:events";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { respond } from "../src/common/http.js";
import { requestLoggingMiddleware } from "../src/common/request-logging.js";
import { AppLogger } from "../src/logging/app-logger.js";
import { NestPinoLogger } from "../src/logging/nest-logger.js";
import { causeOf, mapPrismaError } from "../src/common/prisma-error.js";
import { Prisma } from "@lomi/db";

function capture() {
  const chunks: string[] = [];
  const destination = new Writable({
    write(c, _e, done) {
      chunks.push(String(c));
      done();
    },
  });
  const logger = createLogger({ name: "api", env: {}, destination });
  const lines = () =>
    chunks
      .join("")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  return { logger, lines };
}

describe("respond outside a request context", () => {
  it("logs the coded error and its cause through the root logger", () => {
    const { logger, lines } = capture();
    const app = new AppLogger(logger);
    expect(app.root).toBe(logger);
    const res = {
      status: () => res,
      getHeader: () => undefined,
    } as unknown as Response;
    respond(res, mapPrismaError(new Error("db exploded")));
    const line = lines().find((l) => l.msg === "request failed");
    expect(line).toMatchObject({
      level: "error",
      code: "internal_error",
      statusCode: 500,
    });
    expect(JSON.stringify(line)).toContain("db exploded");
  });
});

function run(finished: boolean) {
  const { logger, lines } = capture();
  const res = Object.assign(new EventEmitter(), {
    statusCode: 200,
    writableFinished: finished,
  });
  const req = { method: "GET", path: "/x", baseUrl: "", headers: {} };
  requestLoggingMiddleware(logger)(req as never, res as never, () => {});
  res.emit("close");
  return lines().filter((l) => l.msg !== undefined);
}

describe("request logging middleware", () => {
  it("logs an aborted request when the response never finished", () => {
    const [line] = run(false);
    expect(line).toMatchObject({ msg: "request aborted", aborted: true });
    expect(line).not.toHaveProperty("statusCode");
  });
  it("logs a completed request with its status", () => {
    expect(run(true)[0]).toMatchObject({
      msg: "request completed",
      statusCode: 200,
    });
  });
});

function nest() {
  const { logger, lines } = capture();
  return { nest: new NestPinoLogger(new AppLogger(logger)), lines };
}

describe("NestPinoLogger", () => {
  it("treats a lone stack param as a stack, not the context", () => {
    const { nest: n, lines } = nest();
    n.error("boom", "Error: boom\n    at foo (file.js:1:1)");
    expect(lines()[0]).toMatchObject({
      stack: expect.stringContaining("at foo"),
    });
    expect(lines()[0]).not.toHaveProperty("context");
  });
  it("keeps the context after a stack", () => {
    const { nest: n, lines } = nest();
    n.error("boom", "Error: boom\n    at foo (file.js:1:1)", "AppCtx");
    expect(lines()[0]).toMatchObject({
      context: "AppCtx",
      stack: expect.stringContaining("at foo"),
    });
  });
  it("does not throw on a circular message", () => {
    const { nest: n, lines } = nest();
    const o: Record<string, unknown> = {};
    o.self = o;
    expect(() => n.log(o)).not.toThrow();
    expect(lines()).toHaveLength(1);
  });
});

describe("sanitised prisma errors", () => {
  it("keep the original stack frames but never the original message", () => {
    const original = new Prisma.PrismaClientKnownRequestError(
      "Invalid `prisma.x.create()` invocation: INSERT INTO secrets VALUES ('hunter2')\nUnique constraint failed",
      { code: "P2010", clientVersion: "test" },
    );
    const frame = "    at originalCaller (/app/somewhere/original.ts:1:1)";
    original.stack = `${original.name}: ${original.message}\n${frame}`;
    const result = mapPrismaError(original);
    if (result.ok) throw new Error("expected a failure");
    const cause = causeOf(result.error) as Error;
    expect(cause.message).toBe("Unique constraint failed");
    expect(cause.stack).toContain(frame);
    expect(cause.stack).not.toContain("hunter2");
    expect(cause.stack).not.toContain("INSERT INTO");
    expect(cause.stack?.split("\n")[0]).toContain("Unique constraint failed");
  });
});
