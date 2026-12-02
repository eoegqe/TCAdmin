import { checkCapability, incidents, permissions, protectedRoutes } from "../functions/api/admin/operations.js";
import { onRequestGet as health } from "../functions/api/health.js";
import { onRequestGet as publicOfficialApps } from "../functions/api/public/official-apps.js";
import { onRequestGet as listOfficialApps, onRequestPost as saveOfficialApp, onRequestDelete as deleteOfficialApp } from "../functions/api/admin/official-apps.js";
import { onRequestPost as exchangeToken } from "../functions/api/auth/token.js";
import { onRequestGet as currentUser } from "../functions/api/auth/me.js";
import { onRequestPost as heartbeat } from "../functions/api/presence/heartbeat.js";
import { onRequestGet as listRoles, onRequestPost as updateRole } from "../functions/api/admin/roles.js";
import { onRequestGet as listOAuthClients, onRequestPost as updateOAuthClient, onRequestDelete as deleteOAuthClient } from "../functions/api/admin/oauth-clients.js";
import { onRequestPost as sendAdminMail } from "../functions/api/admin/send-mail.js";
import { onRequestGet as listVerificationRequests, onRequestPatch as reviewVerificationRequest } from "../functions/api/admin/verification-requests.js";
import { onRequestGet as listServiceMaintenance, onRequestPost as updateServiceMaintenance } from "../functions/api/admin/service-maintenance.js";
import { onRequestGet as listSubAccounts, onRequestPost as updateSubAccounts } from "../functions/api/admin/subaccounts.js";
import { onRequestGet as getMaintenance, onRequestPost as setMaintenance } from "../functions/api/admin/maintenance.js";

const routes = new Map([
  ["GET /api/admin/permissions", permissions],
  ["PATCH /api/admin/permissions", permissions],
  ["GET /api/admin/incidents", incidents],
  ["POST /api/admin/incidents", incidents],
  ["PATCH /api/admin/incidents", incidents],
  ["GET /api/health", health],
  ["GET /api/public/apps", publicOfficialApps],
  ["GET /api/admin/official-apps", listOfficialApps],
  ["POST /api/admin/official-apps", saveOfficialApp],
  ["DELETE /api/admin/official-apps", deleteOfficialApp],
  ["POST /api/auth/token", exchangeToken],
  ["GET /api/auth/me", currentUser],
  ["POST /api/presence/heartbeat", heartbeat],
  ["GET /api/admin/roles", listRoles],
  ["POST /api/admin/roles", updateRole],
  ["GET /api/admin/oauth-clients", listOAuthClients],
  ["POST /api/admin/oauth-clients", updateOAuthClient],
  ["DELETE /api/admin/oauth-clients", deleteOAuthClient],
  ["POST /api/admin/send-mail", sendAdminMail],
  ["GET /api/admin/verification-requests", listVerificationRequests],
  ["PATCH /api/admin/verification-requests", reviewVerificationRequest],
  ["GET /api/admin/maintenance", getMaintenance],
  ["POST /api/admin/maintenance", setMaintenance],
  ["GET /api/admin/service-maintenance", listServiceMaintenance],
  ["POST /api/admin/service-maintenance", updateServiceMaintenance],
  ["GET /api/admin/subaccounts", listSubAccounts],
  ["POST /api/admin/subaccounts", updateSubAccounts]
]);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const route = `${request.method.toUpperCase()} ${url.pathname}`;
    const handler = routes.get(route);

    if (handler) {
      try {
        const context = { request, env, ctx };
        const capability = protectedRoutes.get(route);
        if (capability) {
          const auth = await checkCapability(context, capability);
          if (auth.error) return auth.error;
        }
        return await handler(context);
      } catch (error) {
        console.error("TC Admin API request failed:", error);
        return Response.json(
          { error: "internal_error", message: "The request could not be completed." },
          { status: 500, headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    if (url.pathname.startsWith("/api/")) {
      return Response.json(
        { error: "not_found" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return env.ASSETS.fetch(request);
  }
};
