package auth

import (
	"errors"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/jmoiron/sqlx"
	"golang.org/x/crypto/bcrypt"
)

var db *sqlx.DB

// Claims used in JWT
type Claims struct {
	UserID  int64 `json:"user_id"`
	IsAdmin bool  `json:"is_admin"`
	jwt.RegisteredClaims
}

// Init called from main with sql DB instance
func Init(d *sqlx.DB) {
	db = d
}

// CreateUser inserts a user and returns its id
func CreateUser(email, password string) (int64, error) {
	// hash password
	h, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return 0, err
	}
	var id int64
	err = db.QueryRowx(
		"INSERT INTO users (email, password_hash) VALUES ($1,$2) RETURNING id",
		email, string(h),
	).Scan(&id)
	if err != nil {
		return 0, err
	}
	return id, nil
}

// AuthenticateUser checks email/password
func AuthenticateUser(email, password string) (int64, bool, error) {
	var id int64
	var hash string
	var isAdmin bool
	err := db.QueryRowx("SELECT id, password_hash, is_admin FROM users WHERE email=$1", email).Scan(&id, &hash, &isAdmin)
	if err != nil {
		return 0, false, err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)); err != nil {
		return 0, false, err
	}
	return id, isAdmin, nil
}

func getSecret() []byte {
	s := os.Getenv("JWT_SECRET")
	if s == "" {
		s = "secret" // fallback — change in production
	}
	return []byte(s)
}

// CreateToken produces a JWT for the supplied user id
func CreateToken(userID int64, isAdmin bool) (string, error) {
	claims := &Claims{
		UserID:  userID,
		IsAdmin: isAdmin,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	t := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return t.SignedString(getSecret())
}

// ParseToken parses a jwt string (token only, not "Bearer ...")
func ParseToken(tokenStr string) (*Claims, error) {
	if tokenStr == "" {
		return nil, errors.New("empty token")
	}
	claims := &Claims{}
	_, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (interface{}, error) {
		return getSecret(), nil
	})
	if err != nil {
		return nil, err
	}
	return claims, nil
}

func GetUserIDFromRequest(r *http.Request) (int, error) {
	authHeader := r.Header.Get("Authorization")
	if authHeader == "" {
		return 0, errors.New("no authorization header")
	}
	tokenString := strings.TrimPrefix(authHeader, "Bearer ")
	claims, err := ParseToken(tokenString)
	if err != nil {
		return 0, err
	}
	return int(claims.UserID), nil
}

// ValidateToken checks if a token is valid and not expired
func ValidateToken(tokenStr string) (*Claims, error) {
	if tokenStr == "" {
		return nil, errors.New("empty token")
	}

	// Remove "Bearer " prefix if present
	tokenStr = strings.TrimPrefix(tokenStr, "Bearer ")

	claims, err := ParseToken(tokenStr)
	if err != nil {
		return nil, err
	}

	// Check if token is expired
	if claims.ExpiresAt != nil && claims.ExpiresAt.Before(time.Now()) {
		return nil, errors.New("token expired")
	}

	return claims, nil
}

// GetUserInfoFromToken extracts user information from a valid token
func GetUserInfoFromToken(tokenStr string) (int64, bool, error) {
	claims, err := ValidateToken(tokenStr)
	if err != nil {
		return 0, false, err
	}
	return claims.UserID, claims.IsAdmin, nil
}

// IsUserAdmin queries the database to determine if the user currently has admin rights.
// This should be preferred for authorizing admin endpoints to avoid stale JWT claims.
func IsUserAdmin(userID int64) (bool, error) {
	if db == nil {
		return false, errors.New("db not initialized")
	}
	var isAdmin bool
	if err := db.Get(&isAdmin, "SELECT is_admin FROM users WHERE id = $1", userID); err != nil {
		return false, err
	}
	return isAdmin, nil
}
