package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"backend/internal/auth"
)

// AuthMiddleware validates JWT tokens for protected routes
func AuthMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")
		if authHeader == "" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			json.NewEncoder(w).Encode(map[string]string{"error": "authorization header required"})
			return
		}

		tokenString := strings.TrimPrefix(authHeader, "Bearer ")
		claims, err := auth.ValidateToken(tokenString)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			json.NewEncoder(w).Encode(map[string]string{"error": "invalid or expired token"})
			return
		}

		// Add user info to request context for use in handlers
		ctx := r.Context()
		ctx = context.WithValue(ctx, "user_id", claims.UserID)
		ctx = context.WithValue(ctx, "is_admin", claims.IsAdmin)
		r = r.WithContext(ctx)

		next.ServeHTTP(w, r)
	}
}

// AdminMiddleware requires admin privileges
func AdminMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return AuthMiddleware(func(w http.ResponseWriter, r *http.Request) {
		// Get user id from context and verify admin in DB to avoid stale JWT
		uidVal := r.Context().Value("user_id")
		uid, ok := uidVal.(int64)
		if !ok {
			// Some places may have stored it as int
			if u32, ok2 := uidVal.(int); ok2 {
				uid = int64(u32)
				ok = true
			}
		}
		if !ok {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			json.NewEncoder(w).Encode(map[string]string{"error": "unauthorized"})
			return
		}
		isAdmin, err := auth.IsUserAdmin(uid)
		if err != nil || !isAdmin {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			json.NewEncoder(w).Encode(map[string]string{"error": "admin privileges required"})
			return
		}

		next.ServeHTTP(w, r)
	})
}
