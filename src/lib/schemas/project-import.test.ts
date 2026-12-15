import { describe, expect, it } from "vitest";

import { DEFAULT_ATTACHMENT_PROJECT_BYTES } from "./attachments";
import { DEFAULT_PROJECT_IMPORT_PROXY_BYTES, projectImportBodyLimit } from "./project-import";

describe("projectImportBodyLimit", () => {
  it("allows four base64 characters per byte of quota, plus the quota again", () => {
    expect(projectImportBodyLimit(1)).toBe(5);
    expect(projectImportBodyLimit(4)).toBe(20);
    expect(projectImportBodyLimit(DEFAULT_ATTACHMENT_PROJECT_BYTES)).toBe(
      DEFAULT_PROJECT_IMPORT_PROXY_BYTES - 1,
    );
  });
});
