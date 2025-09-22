# syntax=docker/dockerfile:1

FROM golang:1.25-alpine AS builder
WORKDIR /src

# Install build deps
RUN apk add --no-cache git build-base

# Cache go modules
COPY go.mod go.sum ./
RUN go mod download

# Copy the rest of the backend
COPY . .

# Build the server binary
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o /out/server ./cmd/server

FROM gcr.io/distroless/base-debian12
WORKDIR /app

# Copy binary and migrations
COPY --from=builder /out/server /app/server
COPY internal/db/migrations /app/internal/db/migrations

# Workdir already /app; create storage path in mounted volume when run
EXPOSE 9090

ENTRYPOINT ["/app/server"]
