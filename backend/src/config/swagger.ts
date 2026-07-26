import swaggerJsdoc from "swagger-jsdoc";

export const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: "3.0.3",
    info: {
      title: "WiFi Billing & Hotspot Management API",
      version: "1.0.0",
      description:
        "Multi-tenant ISP billing platform for the Kenyan market — customers, packages, vouchers, M-Pesa/Airtel payments, MikroTik router integration, reporting.",
    },
    servers: [{ url: "/api" }],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ["./src/modules/**/*.routes.ts"],
});
