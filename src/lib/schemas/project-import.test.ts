import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { DEFAULT_ATTACHMENT_PROJECT_BYTES } from "./attachments";
import {
  DEFAULT_PROJECT_IMPORT_CONFIRM_PROXY_BYTES,
  DEFAULT_PROJECT_IMPORT_PROXY_BYTES,
  projectImportBodyLimit,
} from "./project-import";

describe("projectImportBodyLimit", () => {
  it("allows four base64 characters per byte of quota, plus the quota again", () => {
    expect(projectImportBodyLimit(1)).toBe(5);
    expect(projectImportBodyLimit(4)).toBe(20);
    expect(projectImportBodyLimit(DEFAULT_ATTACHMENT_PROJECT_BYTES)).toBe(
      DEFAULT_PROJECT_IMPORT_PROXY_BYTES - 1,
    );
    expect(DEFAULT_PROJECT_IMPORT_CONFIRM_PROXY_BYTES).toBe(
      DEFAULT_PROJECT_IMPORT_PROXY_BYTES + 512 * 1024,
    );
  });

  it("keeps the example proxy one byte above the preview and the confirmation", () => {
    const caddy = readFileSync("docker/production/Caddyfile", "utf8");
    const proxy = readFileSync("docker/production/services.yaml", "utf8");
    const guide = readFileSync("docs/operations.md", "utf8");
    expect(caddy).toContain(
      `OPANEL_PROJECT_IMPORT_PROXY_BYTES:${String(DEFAULT_PROJECT_IMPORT_PROXY_BYTES)}`,
    );
    expect(caddy).toContain(
      `OPANEL_PROJECT_IMPORT_CONFIRM_PROXY_BYTES:${String(DEFAULT_PROJECT_IMPORT_CONFIRM_PROXY_BYTES)}`,
    );
    expect(proxy).toContain(
      `OPANEL_PROJECT_IMPORT_PROXY_BYTES:-${String(DEFAULT_PROJECT_IMPORT_PROXY_BYTES)}`,
    );
    expect(proxy).toContain(
      `OPANEL_PROJECT_IMPORT_CONFIRM_PROXY_BYTES:-${String(DEFAULT_PROJECT_IMPORT_CONFIRM_PROXY_BYTES)}`,
    );
    expect(guide).toContain(`client_max_body_size ${String(DEFAULT_PROJECT_IMPORT_PROXY_BYTES)}`);
    expect(guide).toContain(
      `client_max_body_size ${String(DEFAULT_PROJECT_IMPORT_CONFIRM_PROXY_BYTES)}`,
    );
  });
});
