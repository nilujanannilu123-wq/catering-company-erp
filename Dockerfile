FROM node:22-alpine
WORKDIR /app
COPY backend/package*.json backend/
RUN cd backend && npm install --omit=dev
COPY backend backend
COPY frontend frontend
ENV NODE_ENV=production
WORKDIR /app/backend
USER node
EXPOSE 4000
# applies any new migrations, then starts the API + serves the frontend
CMD ["sh", "-c", "node scripts/migrate.js && node server.js"]
