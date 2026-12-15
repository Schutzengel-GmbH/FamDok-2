ARG NODE_VERSION=24.24.0-alpine
ARG NGINX_VERSION=1.30.9-alpine

# =========================================
# Stage 0: Generate the Prisma types
# =========================================
# shared/generated is not in git, and the frontend imports from it. The generator and its CLI
# are backend dependencies.
FROM node:${NODE_VERSION} AS generate

WORKDIR /app

COPY ./backend/package.json ./backend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY ./backend ./src/backend
COPY ./shared ./src/shared

WORKDIR /app/src/backend

# prisma.config.ts needs the variable to be set; nothing connects to a database
RUN DATABASE_URL=postgresql://user:password@localhost:5432/db npx prisma generate

# =========================================
# Stage 1: Build the Angular Application
# =========================================
# Use a lightweight Node.js image for building (customizable via ARG)
FROM node:${NODE_VERSION} AS builder

# Set the working directory inside the container
WORKDIR /app

# Copy package-related files first to leverage Docker's caching mechanism
COPY ./frontend/package.json ./frontend/package-lock.json ./

RUN --mount=type=bind,source=./frontend/package.json,target=package.json \
    --mount=type=bind,source=./frontend/package-lock.json,target=package-lock.json \
    --mount=type=cache,target=/root/.npm \
    npm ci


# Copy the rest of the application source code into the container
COPY ./frontend ./src/frontend
COPY ./shared ./src/shared
COPY --from=generate /app/src/shared/generated ./src/shared/generated

WORKDIR /app/src/frontend

# Build the Angular application
RUN npm run build

# =========================================
# Stage 2: Prepare Nginx to Serve Static Files
# =========================================

# Docker official image, run as the non-root nginx user: nginx.conf keeps the pid and temp files in
# /tmp and listens on 8080.
FROM nginx:${NGINX_VERSION} AS runner

# Copy custom Nginx config
COPY ./frontend/nginx.conf /etc/nginx/nginx.conf

# Copy the static build output from the build stage to Nginx's default HTML serving directory
COPY --chown=nginx:nginx --from=builder /app/src/frontend/dist/ /usr/share/nginx/html

# Entrypoint that renders assets/config.json from config.template.json using
# envsubst at container start, so deployment config (API/Keycloak URLs) can
# change with just a container restart, not an image rebuild. --chmod is set
# directly on the COPY (rather than a separate RUN chmod).
COPY --chmod=755 ./frontend/docker-entrypoint.sh /docker-entrypoint.sh

# Use a built-in non-root user for security best practices
USER nginx

# Expose port 8080 to allow HTTP traffic
EXPOSE 8080

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["-g", "daemon off;"]
