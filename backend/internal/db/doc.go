// Package db initializes the Postgres connection via sqlx and defines
// shared DTOs used by handlers for JSON responses. Migrations live under
// internal/db/migrations and are applied at server startup.
package db
