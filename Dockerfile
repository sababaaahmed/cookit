# ---- build the React front end ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY client ./client
RUN npm run build

# ---- run the server ----
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8054
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY --from=build /app/dist ./dist
EXPOSE 8054
CMD ["node", "server/server.js"]
