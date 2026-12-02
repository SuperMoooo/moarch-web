import { describe, expect, it } from "vitest";

import {
  FEATURE_NAME_RULE,
  PROJECT_NAME_RULE,
  checkFeatureName,
  checkProjectName,
  featureNameForms,
} from "../src/naming.ts";

describe("project names", () => {
  it.each(["shop", "my-shop", "shop2", "a", "a1-b2-c3", "x".repeat(50)])("accepts %s", (name) => {
    expect(checkProjectName(name)).toBeUndefined();
  });

  it.each([
    ["Shop", "uppercase"],
    ["my app", "a space"],
    ["../x", "a path"],
    ["a--b", "a double hyphen"],
    ["shop-", "a trailing hyphen"],
    ["-shop", "a leading hyphen"],
    ["1shop", "a leading digit"],
    ["my_shop", "an underscore"],
    ["", "nothing"],
    ["x".repeat(51), "51 characters"],
  ])("refuses %s (%s) with the rule", (name) => {
    expect(checkProjectName(name)).toContain(PROJECT_NAME_RULE);
  });

  it.each(["con", "prn", "aux", "nul", "com1", "com9", "lpt1", "lpt9"])(
    "refuses the Windows device name %s",
    (name) => {
      expect(checkProjectName(name)).toContain("Windows");
    },
  );

  it.each(["react", "react-dom", "next", "vite", "zod", "msw", "prettier"])(
    "refuses %s, a package the project depends on",
    (name) => {
      expect(checkProjectName(name)).toContain("depends on");
    },
  );
});

describe("feature names", () => {
  it.each(["orders", "order-items", "api-keys", "healthy", "asset-tags"])("accepts %s", (name) => {
    expect(checkFeatureName(name)).toBeUndefined();
  });

  it.each(["Orders", "order items", "a--b", "1x"])("refuses %s with the rule", (name) => {
    expect(checkFeatureName(name)).toContain(FEATURE_NAME_RULE);
  });

  it.each(["api", "health", "assets"])("refuses %s, a path the app forwards or serves", (name) => {
    expect(checkFeatureName(name)).toContain("reserved");
  });

  it("refuses index, whose mock API handlers would replace the handler index", () => {
    expect(checkFeatureName("index")).toContain("src/testing/handlers/index.ts");
  });

  it("derives every form a feature's files need", () => {
    expect(featureNameForms("order-items")).toEqual({
      kebab: "order-items",
      camel: "orderItems",
      pascal: "OrderItems",
      title: "Order Items",
    });
  });
});
