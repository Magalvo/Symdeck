import { describe, expect, it } from "vitest";

import { DEFAULT_ATTACHMENT_PROJECT_BYTES } from "./attachments";
import { DEFAULT_PROJECT_IMPORT_PROXY_BYTES, projectImportBodyLimit } from "./project-import";

describe("projectImportBodyLimit", () => {
  it("allows the project quota as base64 plus the quota again for the rest of the file", () => {
    expect(projectImportBodyLimit(1)).toBe(4 + 1);
    expect(projectImportBodyLimit(4)).toBe(8 + 4);
    expect(projectImportBodyLimit(DEFAULT_ATTACHMENT_PROJECT_BYTES)).toBe(
      DEFAULT_PROJECT_IMPORT_PROXY_BYTES - 1,
    );
  });
});
