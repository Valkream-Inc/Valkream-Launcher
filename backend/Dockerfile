# Serveur de fichiers (public/ : configs, latest, fichiers des jeux).
# Construction depuis le dossier backend : docker build -t valkream-backend backend
# Node 24 exécute le TypeScript directement (comme `yarn dev:back`), sans étape de build.
FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY src ./src
COPY public ./public

EXPOSE 3000
USER node
CMD ["node", "./src/server.ts"]
