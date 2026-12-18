import { describe, expect, it } from "vitest";

import { classifyPullRequestList } from "./work-item";

describe("gh pull request list (WS-249)", () => {
  it("reads an open pull request, an empty list, a failure and text that is not a list", () => {
    expect(classifyPullRequestList(false, "[]")).toBe("none");
    expect(classifyPullRequestList(false, '[{"number":7}]')).toBe("open");
    expect(classifyPullRequestList(true, "[]")).toBe("unknown");
    expect(classifyPullRequestList(false, "not json")).toBe("unknown");
    expect(classifyPullRequestList(false, '{"number":7}')).toBe("unknown");
  });
});
