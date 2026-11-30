FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM golang:1.26-alpine AS api
WORKDIR /src
COPY app/go.mod app/go.sum ./
RUN go mod download
COPY app/src ./src
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o /candela-api ./src

FROM alpine:3.20
WORKDIR /app
COPY --from=api /candela-api ./candela-api
COPY --from=web /web/dist ./static
EXPOSE 8000
CMD ["./candela-api"]
