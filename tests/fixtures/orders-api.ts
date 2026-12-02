// An API description in moarch-py's shape, for the openapi and create feature tests.

/** A moarch-py style API: orders, a page of them, and one by ID. */
export const ORDERS_API = {
  openapi: "3.1.0",
  info: { title: "Shop", version: "1.0.0" },
  paths: {
    "/api/v1/orders": {
      get: {
        tags: ["Orders"],
        operationId: "list_orders_api_v1_orders_get",
        summary: "List orders",
        responses: {
          "200": {
            description: "A page",
            content: { "application/json": { schema: { $ref: "#/components/schemas/OrderPage" } } },
          },
        },
      },
      post: {
        tags: ["Orders"],
        operationId: "create_order_api_v1_orders_post",
        responses: { "201": { description: "Created" } },
      },
    },
    "/api/v1/orders/{order_id}": {
      get: {
        tags: ["Orders"],
        operationId: "read_order_api_v1_orders__order_id__get",
        parameters: [{ name: "order_id", in: "path", required: true, schema: { type: "integer" } }],
        responses: { "200": { description: "One" } },
      },
    },
    "/api/v1/order-items": {
      get: {
        tags: ["Order Items"],
        responses: {
          "200": {
            description: "All",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Order" } },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Order: {
        type: "object",
        required: ["id", "item", "paid", "status", "placed_at", "lines"],
        properties: {
          id: { type: "integer" },
          item: { type: "string" },
          paid: { type: "boolean" },
          status: { type: "string", enum: ["open", "shipped"] },
          placed_at: { type: "string", format: "date-time" },
          note: { type: "string" },
          lines: { type: "array", items: { type: "string" } },
        },
      },
      OrderPage: {
        type: "object",
        required: ["items", "total", "page"],
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/Order" } },
          total: { type: "integer" },
          page: { type: "integer" },
        },
      },
    },
  },
};
