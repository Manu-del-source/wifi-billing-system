FROM node:20-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm install

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build

FROM base AS runtime
ENV NODE_ENV=production
# Use the generated Prisma Client from the build stage, not the pre-generation dependencies.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package.json ./
# Catch a missing generated client during image build, rather than at startup.
RUN node -e 'const { PrismaClient } = require("@prisma/client"); new PrismaClient();'
EXPOSE 4000
CMD ["node", "dist/server.js"]
