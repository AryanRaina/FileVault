package middleware

import (
	"net/http"

	"backend/internal/auth"
	"backend/internal/rate"
)

// RateLimitMiddleware applies a per-user rate limit using the provided limiter.
// It attempts to extract the user ID from the Authorization header. If no valid
// token is present, it passes through without enforcing a limit so the underlying
// handler can return the correct auth error. This keeps behavior consistent while
// ensuring valid, authenticated calls are limited per user.
func RateLimitMiddleware(l *rate.Limiter) func(http.HandlerFunc) http.HandlerFunc {
	return func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			token := r.Header.Get("Authorization")
			if token != "" {
				// Validate token and get user id; ignore errors and let handler decide auth
				claims, err := auth.ValidateToken(token)
				if err == nil {
					if ok, _ := l.Allow(r.Context(), claims.UserID); !ok {
						w.Header().Set("Content-Type", "application/json")
						w.WriteHeader(http.StatusTooManyRequests)
						w.Write([]byte(`{"error":"rate limit exceeded"}`))
						return
					}
				}
			}
			next.ServeHTTP(w, r)
		}
	}
}
