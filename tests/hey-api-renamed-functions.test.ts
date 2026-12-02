// A feature's hooks import the generated client's functions by the names
// moarch-web derives from the API description. hey-api does not export some
// names as they are: an operation ID that is a JavaScript keyword or global
// (`eval`, `history`, `process`, `fetch`, `location`, …) gets a trailing
// underscore (`history_`). An import of `history` then fails the project's
// typecheck, while `create feature` reports success. The API description can
// come from any third-party API, where such short operation IDs are common.
import { describe, expect, it } from "vitest";

import { operationsTagged, parseOpenApi } from "../src/openapi.ts";

/** An API with one GET tagged `orders`, whose operation ID is [operationId]. */
function apiWithOperation(operationId: string): string {
  return JSON.stringify({
    openapi: "3.1.0",
    info: { title: "Shop", version: "1.0.0" },
    paths: {
      "/api/v1/orders/x": { get: { tags: ["Orders"], operationId, responses: {} } },
    },
  });
}

// Each pair is an operation ID and the name hey-api 0.99 exported for it from
// src/lib/api/generated/sdk.gen.ts in a generated project.
const NAMES_HEY_API_EXPORTS: readonly [string, string][] = [
  ["history", "history_"],
  ["process", "process_"],
  ["eval", "eval_"],
];

describe("the generated client's function names", { tags: ["security"] }, () => {
  it.each(NAMES_HEY_API_EXPORTS)(
    "never imports operation %s under a name the generated client does not export (%s)",
    (operationId, exportedName) => {
      const { operations } = operationsTagged(
        parseOpenApi(apiWithOperation(operationId)),
        "orders",
      );

      // Skipping the operation, with a warning, is as good as naming it right.
      const wrongNames = operations
        .map((operation) => operation.functionName)
        .filter((name) => name !== exportedName);
      expect(wrongNames).toEqual([]);
    },
  );
});
