import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  OpenApiError,
  exampleFor,
  findListable,
  heyApiFunctionName,
  operationsTagged,
  parseOpenApi,
  readOpenApi,
  type OpenApiDocument,
} from "../src/openapi.ts";

import { ORDERS_API } from "./fixtures/orders-api.ts";

function documentOf(value: unknown): OpenApiDocument {
  return parseOpenApi(JSON.stringify(value));
}

describe("reading the API description", () => {
  it.each([
    ["text that is not JSON", "{"],
    ["JSON that is not an object", "[]"],
    ["no openapi version", JSON.stringify({ paths: {} })],
    ["Swagger 2", JSON.stringify({ swagger: "2.0", paths: {} })],
    ["no paths", JSON.stringify({ openapi: "3.1.0" })],
  ])("refuses %s", (_case, text) => {
    expect(() => parseOpenApi(text)).toThrow(OpenApiError);
  });

  it("says to run pnpm api:pull when openapi.json is missing", () => {
    const root = mkdtempSync(join(tmpdir(), "moarch-web-openapi-"));

    expect(() => readOpenApi(root)).toThrow(/pnpm api:pull/);
  });

  it("says to run pnpm api:pull when openapi.json is not valid", () => {
    const root = mkdtempSync(join(tmpdir(), "moarch-web-openapi-"));
    writeFileSync(join(root, "openapi.json"), "not json");

    expect(() => readOpenApi(root)).toThrow(/pnpm api:pull/);
  });
});

describe("hey-api's function names", () => {
  // Each expected name is what hey-api 0.99 itself derives.
  it.each([
    ["check_liveness_health_get", "checkLivenessHealthGet"],
    ["list_orders_api_v1_orders_get", "listOrdersApiV1OrdersGet"],
    ["listOrders", "listOrders"],
    ["getHTTPStatus", "getHttpStatus"],
    ["Orders.List", "ordersList"],
    ["create-order", "createOrder"],
    ["123abc", "abc"],
    ["get_user_by_ID", "getUserById"],
    ["XMLHttpRequest", "xmlHttpRequest"],
    ["order items", "orderItems"],
    ["$weird+name", "weirdName"],
    ["v2_get_items", "v2GetItems"],
    ["ListAPIKeys", "listApiKeys"],
    ["ab12cd", "ab12Cd"],
    ["get_items_2_fast", "getItems2Fast"],
    ["APIKey", "apiKey"],
    // hey-api 0.99 adds an underscore to the names it reserves (U19).
    ["delete", "delete_"],
    ["class", "class_"],
    ["history", "history_"],
    ["set_timeout", "setTimeout_"],
    ["type", "type_"],
    ["Map", "map"],
  ])("names %s as %s", (operationId, name) => {
    expect(heyApiFunctionName(operationId, "get", "/x")).toBe(name);
  });

  it("names an operation with no ID from its method and path", () => {
    expect(heyApiFunctionName(undefined, "get", "/api/v1/orders/{order_id}")).toBe(
      "getApiV1OrdersByOrderId",
    );
  });
});

describe("the operations of a feature", () => {
  it("takes the operations tagged with the feature's name, ignoring case", () => {
    const { operations } = operationsTagged(documentOf(ORDERS_API), "orders");

    expect(operations.map((operation) => operation.functionName)).toEqual([
      "listOrdersApiV1OrdersGet",
      "createOrderApiV1OrdersPost",
      "readOrderApiV1OrdersOrderIdGet",
    ]);
  });

  it("reads spaces in a tag as hyphens", () => {
    const { operations } = operationsTagged(documentOf(ORDERS_API), "order-items");

    expect(operations.map((operation) => operation.functionName)).toEqual(["getApiV1OrderItems"]);
  });

  it("finds nothing for a feature no operation is tagged with", () => {
    expect(operationsTagged(documentOf(ORDERS_API), "reports").operations).toEqual([]);
  });

  it("skips an operation outside /api/, which the browser cannot reach through the app", () => {
    const document = documentOf({
      openapi: "3.1.0",
      paths: { "/orders": { get: { tags: ["orders"], operationId: "listOrders", responses: {} } } },
    });

    const { operations, skipped } = operationsTagged(document, "orders");

    expect(operations).toEqual([]);
    expect(skipped[0]?.reason).toContain("/api/");
  });

  // `delete` and `class` were skipped here until hey-api was seen naming them
  // `delete_` and `class_`: the user chose to follow hey-api (U19).
  it.each(["*/"])(
    "skips an operation whose derived name %s is not a valid identifier, with a reason",
    (operationId) => {
      const document = documentOf({
        openapi: "3.1.0",
        paths: { "/api/v1/x": { get: { tags: ["x"], operationId, responses: {} } } },
      });

      const { operations, skipped } = operationsTagged(document, "x");

      expect(operations).toEqual([]);
      expect(skipped).toHaveLength(1);
      expect(skipped[0]?.reason).toContain("not a valid");
    },
  );
});

describe("the list a feature's page shows", () => {
  it("is the first GET with no path parameter whose answer is a page of items", () => {
    const document = documentOf(ORDERS_API);
    const listable = findListable(document, operationsTagged(document, "orders").operations);

    expect(listable?.operation.functionName).toBe("listOrdersApiV1OrdersGet");
    expect(listable?.isPage).toBe(true);
    expect(listable?.columns).toEqual(["id", "item", "paid", "status", "placed_at", "note"]);
  });

  it("is a GET whose answer is an array", () => {
    const document = documentOf(ORDERS_API);
    const listable = findListable(document, operationsTagged(document, "order-items").operations);

    expect(listable?.isPage).toBe(false);
  });

  it("is missing when only writes or GETs with path parameters match", () => {
    const document = documentOf({
      openapi: "3.1.0",
      paths: {
        "/api/v1/x/{id}": {
          get: {
            tags: ["x"],
            parameters: [{ name: "id", in: "path", required: true }],
            responses: { "200": { description: "One" } },
          },
        },
      },
    });

    expect(findListable(document, operationsTagged(document, "x").operations)).toBeUndefined();
  });

  it("is missing when the GET needs a query parameter", () => {
    const document = documentOf({
      openapi: "3.1.0",
      paths: {
        "/api/v1/x": {
          get: {
            tags: ["x"],
            parameters: [{ name: "q", in: "query", required: true }],
            responses: {
              "200": {
                description: "All",
                content: { "application/json": { schema: { type: "array", items: {} } } },
              },
            },
          },
        },
      },
    });

    expect(findListable(document, operationsTagged(document, "x").operations)).toBeUndefined();
  });
});

describe("the example answer the mock API gives", () => {
  it("fills each required field, one item in a page, and total 1", () => {
    const document = documentOf(ORDERS_API);
    const listable = findListable(document, operationsTagged(document, "orders").operations);

    expect(listable === undefined ? undefined : exampleFor(document, listable)).toEqual({
      items: [
        {
          id: 1,
          item: "example",
          paid: true,
          status: "open",
          placed_at: "2026-01-01T00:00:00Z",
          lines: [],
        },
      ],
      total: 1,
      page: 1,
    });
  });

  /** An API listing `Node`s, each with [fieldCount] required fields of [fieldType]. */
  function nodeListApi(fieldCount: number, fieldType: unknown): unknown {
    const properties: Record<string, unknown> = {};
    for (let index = 0; index < fieldCount; index += 1) {
      properties[`child${String(index)}`] = fieldType;
    }
    return {
      openapi: "3.1.0",
      paths: {
        "/api/v1/nodes": {
          get: {
            tags: ["nodes"],
            operationId: "list_nodes",
            responses: {
              "200": {
                description: "Nodes",
                content: {
                  "application/json": {
                    schema: { type: "array", items: { $ref: "#/components/schemas/Node" } },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Node: {
            type: "object",
            required: Object.keys(properties),
            properties,
          },
        },
      },
    };
  }

  it("stays small for a schema that refers to itself through required fields (U3)", () => {
    const api = nodeListApi(8, {
      anyOf: [{ $ref: "#/components/schemas/Node" }, { type: "null" }],
    });
    const document = documentOf(api);
    const listable = findListable(document, operationsTagged(document, "nodes").operations);

    const example = listable === undefined ? undefined : exampleFor(document, listable);

    expect(JSON.stringify(example).length).toBeLessThan(5_000);
  });

  it("stays small for a chain of distinct schemas that each need several of the next (U3)", () => {
    const depth = 12;
    const schemas: Record<string, unknown> = {};
    for (let level = 0; level < depth; level += 1) {
      const child = { $ref: `#/components/schemas/Level${String(level + 1)}` };
      schemas[`Level${String(level)}`] = {
        type: "object",
        required: ["a", "b", "c", "d"],
        properties: { a: child, b: child, c: child, d: child },
      };
    }
    schemas[`Level${String(depth)}`] = { type: "object", properties: {} };
    const api = nodeListApi(1, { type: "string" }) as {
      paths: Record<string, unknown>;
      components: { schemas: Record<string, unknown> };
    };
    api.components.schemas = schemas;
    api.paths["/api/v1/nodes"] = {
      get: {
        tags: ["nodes"],
        responses: {
          "200": {
            description: "Nodes",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Level0" } },
              },
            },
          },
        },
      },
    };
    const document = documentOf(api);
    const listable = findListable(document, operationsTagged(document, "nodes").operations);

    const example = listable === undefined ? undefined : exampleFor(document, listable);

    expect(JSON.stringify(example).length).toBeLessThan(50_000);
  });
});
