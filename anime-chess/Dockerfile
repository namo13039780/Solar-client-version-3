# Game server + web client in one container.  docker build -t anime-chess . && docker run -p 3001:3001 -v ac-data:/data anime-chess
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3001 DB_FILE=/data/anime-chess.db
VOLUME /data
EXPOSE 3001
CMD ["npm", "start"]
