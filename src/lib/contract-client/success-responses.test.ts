import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { EndpointContract } from "@/lib/openapi/contract";
import { contracts } from "@/lib/openapi/contracts";

import { successResponses } from "./core";

// The contract client parses a success with the contract's `2xx` entry for the status
// answered (WT-17 decision 3, amended 2026-12-04; WS-159 test 3): each such entry must be
// one the client can read, JSON or no content. An event stream is not called through it.

function kindsOf(contract: EndpointContract): string[] {
  return Object.values(successResponses(contract)).map((entry) =>
    "schema" in entry
      ? "json"
      : "noContent" in entry
        ? "none"
        : "eventStream" in entry
          ? "stream"
          : "binary" in entry
            ? "binary"
            : "other",
  );
}

describe("successResponses", () => {
  it("finds in every contract 2xx entries the client can read, or all a stream", () => {
    const failing = contracts.filter((contract) => {
      try {
        const kinds = kindsOf(contract);
        const callable = kinds.every(
          (kind) => kind === "json" || kind === "none" || kind === "binary",
        );
        const stream = kinds.every((kind) => kind === "stream");
        return !callable && !stream;
      } catch {
        return true;
      }
    });

    expect(contracts.length).toBeGreaterThan(0);
    expect(failing.map(({ method, path }) => `${method} ${path}`)).toEqual([]);
  });

  it("answers each 2xx entry by its status", () => {
    const found = { description: "Found.", schema: z.object({}) };
    const made = { description: "Made.", schema: z.object({}) };
    const two: EndpointContract = {
      method: "post",
      path: "/api/v1/things",
      summary: "Things",
      access: { kind: "authenticated" },
      responses: { 200: found, 201: made, 404: { description: "None.", problem: true } },
    };

    expect(successResponses(two)).toEqual({ 200: found, 201: made });
  });

  it("refuses a contract with no 2xx entry", () => {
    const none: EndpointContract = {
      method: "post",
      path: "/api/v1/things",
      summary: "Things",
      access: { kind: "authenticated" },
      responses: { 404: { description: "None.", problem: true } },
    };

    expect(() => successResponses(none)).toThrow("POST /api/v1/things has no success response");
  });
});
