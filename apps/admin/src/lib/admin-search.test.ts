import { describe, expect, it } from "vitest";
import { filterAdminCommands } from "./admin-search";

describe("Admin Global Search (Ctrl+K)", () => {
  it("finds workspaces and SKUs by keyword", () => {
    expect(filterAdminCommands("shiprocket").some((i) => i.workspace === "shipping")).toBe(true);
    expect(filterAdminCommands("credit note").some((i) => i.workspace === "finance")).toBe(true);
    expect(filterAdminCommands("badam").some((i) => i.id === "sku_mamra")).toBe(true);
  });
});
