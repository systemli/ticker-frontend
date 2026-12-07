FROM node:24-alpine3.23 AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Unprivileged variant of the official image: runs as uid 101 and needs no
# capabilities, so it also starts with all of them dropped.
FROM nginxinc/nginx-unprivileged:stable-alpine3.23

COPY --from=builder /app/dist /usr/share/nginx/html
# Rendered by the base image's envsubst at container start, so TICKER_API_URL is
# a runtime setting rather than a mount. The default only keeps nginx starting --
# it resolves an unset variable and an unresolvable upstream is a fatal error, so
# without it the container would exit instead of serving the app. Override it with
# the address of your API.
ENV TICKER_API_URL=http://127.0.0.1:8080/v1
# Port nginx listens on inside the container, rendered into the template like
# TICKER_API_URL. Keep it unprivileged (>= 1024), the image runs without root.
ENV NGINX_PORT=8080
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template

EXPOSE 8080
