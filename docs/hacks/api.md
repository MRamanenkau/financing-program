# API hacks

## Login without a password

- **What:** `POST /api/v1/auth/login` returns a signed token for any registered email; no password is checked. It is throttled to 5 requests per minute.
- **Where:** `src/api/auth/auth.controller.ts` (`@Post('login')`, the Swagger description says "Development stub"); `guide/security.md`, "Authentication and Authorization".
- **Why:** the API verifies tokens but does not run an identity provider; a stub that pretends to check passwords would be worse than an honest one. A real system delegates login to Cognito, Auth0 or Keycloak (`guide/security.md`).
- **If cleaned up:** adding a password check here turns the stub into a half-built identity provider; the decision is to replace the endpoint, not to extend it.
