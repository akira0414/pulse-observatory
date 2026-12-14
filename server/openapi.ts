const json = (schema: object) => ({ "application/json": { schema } });
const response = { description: "成功", content: json({ type: "object" }) };
const filters = [
  "q",
  "level",
  "days",
  "service",
  "region",
  "trace",
  "cursor",
  "includeSummary",
].map((name) => ({ in: "query", name, schema: { type: "string" } }));
const body = (properties: object, required: string[]) => ({
  required: true,
  content: json({
    type: "object",
    properties,
    required,
    additionalProperties: false,
  }),
});
export const openapi = {
  openapi: "3.0.3",
  info: {
    title: "PULSE Observability API",
    version: "2.0.0",
    description:
      "Same-origin cookie authentication. All dates UTC. Demo data reference: 2026-12-30. Logs and dashboard share a single search engine per explore response.",
  },
  servers: [{ url: "/api" }],
  components: {
    securitySchemes: {
      cookieAuth: { type: "apiKey", in: "cookie", name: "pulse_session" },
    },
  },
  security: [{ cookieAuth: [] }],
  paths: {
    "/account": {
      patch: {
        summary:
          "Update own display name and login email; email change requires currentPassword",
        requestBody: body(
          {
            name: { type: "string", minLength: 1, maxLength: 80 },
            email: { type: "string", format: "email" },
            currentPassword: {
              type: "string",
              format: "password",
              maxLength: 128,
            },
          },
          ["name", "email"],
        ),
        responses: {
          200: response,
          403: { description: "Current password required" },
          409: { description: "Email already used" },
        },
      },
    },
    "/health": {
      get: {
        summary: "Health and active data sources",
        security: [],
        responses: { 200: response },
      },
    },
    "/session": {
      post: {
        summary: "Sign in; role is assigned by server",
        security: [],
        requestBody: body(
          {
            email: { type: "string", format: "email" },
            password: { type: "string", format: "password" },
          },
          ["email", "password"],
        ),
        responses: {
          200: response,
          401: { description: "Invalid credentials" },
        },
      },
      get: { summary: "Current user", responses: { 200: response } },
      delete: {
        summary: "Sign out",
        responses: { 204: { description: "Signed out" } },
      },
    },
    "/explore": {
      get: {
        summary: "Consistent logs + aggregated dashboard",
        parameters: [
          ...filters,
          {
            in: "query",
            name: "limit",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 25 },
          },
        ],
        responses: {
          200: response,
          400: { description: "Invalid filters or cursor" },
        },
      },
    },
    "/logs/{id}": {
      get: {
        summary: "Log details",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "integer" },
          },
        ],
        responses: { 200: response, 404: { description: "Not found" } },
      },
    },
    "/saved-searches": {
      get: {
        summary: "List own searches",
        responses: {
          200: {
            description: "Search list",
            content: json({ type: "array", items: { type: "object" } }),
          },
        },
      },
      post: {
        summary: "Save a search",
        requestBody: body(
          {
            name: { type: "string", maxLength: 80 },
            filters: { type: "object" },
          },
          ["name", "filters"],
        ),
        responses: { 201: response },
      },
    },
    "/saved-searches/{id}": {
      parameters: [
        { in: "path", name: "id", required: true, schema: { type: "string" } },
      ],
      patch: {
        summary: "Rename own saved search",
        requestBody: body({ name: { type: "string", maxLength: 80 } }, [
          "name",
        ]),
        responses: { 200: response, 404: { description: "Not found" } },
      },
      delete: {
        summary: "Delete own saved search",
        responses: {
          204: { description: "Deleted" },
          404: { description: "Not found" },
        },
      },
    },
    "/jobs": {
      get: {
        summary: "List own persistent jobs",
        responses: {
          200: {
            description: "Job list",
            content: json({ type: "array", items: { type: "object" } }),
          },
        },
      },
      post: {
        summary: "Create export or reindex (admin)",
        requestBody: body(
          {
            type: { type: "string", enum: ["export", "reindex"] },
            filters: { type: "object" },
          },
          ["type"],
        ),
        responses: { 202: response, 403: { description: "Admin required" } },
      },
    },
    "/jobs/{id}/download": {
      get: {
        summary: "Download own completed CSV (admin)",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          200: {
            description: "CSV",
            content: {
              "text/csv": { schema: { type: "string", format: "binary" } },
            },
          },
          409: { description: "Not ready" },
        },
      },
    },
    "/system": {
      get: {
        summary: "Runtime metrics and active services",
        responses: { 200: response },
      },
    },
    "/audit": {
      get: {
        summary: "Recent administrative audit events (admin)",
        responses: { 200: response },
      },
    },
  },
};
