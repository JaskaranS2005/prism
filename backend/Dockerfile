FROM node:24-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
RUN npm ci

COPY backend ./backend
RUN DATABASE_URL=postgresql://build:build@localhost:5432/prism \
  DIRECT_DATABASE_URL=postgresql://build:build@localhost:5432/prism \
  npm run db:generate --workspace=@prism/backend \
  && npm run build --workspace=@prism/backend

FROM build AS migrate
ENV NODE_ENV=production
CMD ["npm", "run", "db:migrate:deploy", "--workspace=@prism/backend"]

FROM build AS runtime
ENV NODE_ENV=production
ENV PORT=8000
RUN npm prune --omit=dev
USER node
EXPOSE 8000
CMD ["npm", "run", "start", "--workspace=@prism/backend"]
