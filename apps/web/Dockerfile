FROM node:22-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG NEXTAUTH_URL=http://localhost:3000
ARG NEXTAUTH_SECRET=change-me
ARG KEYCLOAK_ISSUER=http://localhost:8080/realms/aegis-ops
ARG KEYCLOAK_INTERNAL_URL=http://keycloak:8080/realms/aegis-ops
ARG KEYCLOAK_CLIENT_ID=aegis-ops-web
ARG KEYCLOAK_CLIENT_SECRET=aegis-ops-web-secret
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXTAUTH_URL=$NEXTAUTH_URL \
    NEXTAUTH_SECRET=$NEXTAUTH_SECRET \
    KEYCLOAK_ISSUER=$KEYCLOAK_ISSUER \
    KEYCLOAK_INTERNAL_URL=$KEYCLOAK_INTERNAL_URL \
    KEYCLOAK_CLIENT_ID=$KEYCLOAK_CLIENT_ID \
    KEYCLOAK_CLIENT_SECRET=$KEYCLOAK_CLIENT_SECRET
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace=@aegis-ops/web --include-workspace-root
COPY apps/web apps/web
COPY packages/shared packages/shared
WORKDIR /app/apps/web
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=build /app/apps/web/public ./apps/web/public
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
