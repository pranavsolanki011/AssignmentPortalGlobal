# Stage 1: Build the frontend application
FROM node:20-alpine as build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Serve the application with Node.js Proxy
FROM node:20-alpine

WORKDIR /app

# Install the proxy and auth dependencies
RUN npm init -y && \
    npm pkg set type="module" && \
    npm install express@4 http-proxy-middleware google-auth-library

# Copy the built React assets
COPY --from=build /app/dist ./dist

# Copy our new server script
COPY server.js .

ENV PORT=8080
# BACKEND_URL should be provided at runtime (e.g., https://my-backend-url)

EXPOSE 8080

CMD ["node", "server.js"]
