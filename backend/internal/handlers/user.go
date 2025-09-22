package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"backend/internal/auth"
	"backend/internal/storage"
	"backend/internal/utils"

	"github.com/jmoiron/sqlx"
)

type UserHandler struct {
	db    *sqlx.DB
	store *storage.LocalStorage
}

func NewUserHandler(db *sqlx.DB, store *storage.LocalStorage) *UserHandler {
	return &UserHandler{db: db, store: store}
}

// parsePostgreSQLArray parses PostgreSQL array format to Go slice
func parsePostgreSQLArray(arrayStr string) []string {
	if arrayStr == "" || arrayStr == "{}" {
		return []string{}
	}

	// Remove curly braces
	arrayStr = strings.Trim(arrayStr, "{}")
	if arrayStr == "" {
		return []string{}
	}

	// Split by comma and clean up each element
	var result []string
	parts := strings.Split(arrayStr, ",")
	for _, part := range parts {
		part = strings.TrimSpace(part)
		// Remove surrounding quotes if present
		if len(part) >= 2 && part[0] == '"' && part[len(part)-1] == '"' {
			part = part[1 : len(part)-1]
		}
		if part != "" {
			result = append(result, part)
		}
	}

	return result
}

type signupReq struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h *UserHandler) Signup(w http.ResponseWriter, r *http.Request) {
	var in signupReq
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	if in.Email == "" || in.Password == "" {
		http.Error(w, "email and password required", http.StatusBadRequest)
		return
	}

	// Check if this is the first user (make them admin)
	var userCount int
	err := h.db.Get(&userCount, "SELECT COUNT(*) FROM users")
	if err != nil {
		http.Error(w, "database error", http.StatusInternalServerError)
		return
	}

	// If this is the first user, make them admin
	isFirstUser := userCount == 0
	_, err = auth.CreateUser(in.Email, in.Password)
	if err != nil {
		http.Error(w, "could not create user: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// If this was the first user, promote them to admin
	if isFirstUser {
		_, err = h.db.Exec("UPDATE users SET is_admin = true WHERE email = $1", in.Email)
		if err != nil {
			// Log error but don't fail the signup
			fmt.Printf("Warning: Failed to promote first user to admin: %v\n", err)
		}
	}

	w.WriteHeader(http.StatusCreated)
	w.Write([]byte(`{"ok":true}`))
}

type loginReq struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h *UserHandler) Login(w http.ResponseWriter, r *http.Request) {
	var in loginReq
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	uid, isAdmin, err := auth.AuthenticateUser(in.Email, in.Password)
	if err != nil {
		http.Error(w, "invalid credentials", http.StatusUnauthorized)
		return
	}
	token, err := auth.CreateToken(uid, isAdmin)
	if err != nil {
		http.Error(w, "token error", http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"token": "Bearer " + token})
}

func (h *UserHandler) Logout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	// For JWT-based authentication, logout is primarily client-side
	// The token will naturally expire, but we can provide a success response
	// In a more sophisticated system, you might maintain a blacklist of tokens

	json.NewEncoder(w).Encode(map[string]string{
		"message": "Logged out successfully",
		"ok":      "true",
	})
}

func (h *UserHandler) ValidateSession(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	token := r.Header.Get("Authorization")
	if token == "" {
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(map[string]string{"error": "no token provided"})
		return
	}

	claims, err := auth.ValidateToken(token)
	if err != nil {
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(map[string]string{"error": "invalid or expired token"})
		return
	}

	// Get user email and current admin flag for response (avoid stale JWT claims)
	var email string
	var isAdmin bool
	err = h.db.Get(&email, "SELECT email FROM users WHERE id = $1", claims.UserID)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "user not found"})
		return
	}

	isAdmin, _ = auth.IsUserAdmin(claims.UserID)

	json.NewEncoder(w).Encode(map[string]interface{}{
		"valid":      true,
		"user_id":    claims.UserID,
		"email":      email,
		"is_admin":   isAdmin,
		"expires_at": claims.ExpiresAt,
	})
}

type PromoteUserRequest struct {
	Email string `json:"email"`
}

func (h *UserHandler) PromoteToAdmin(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	// Check if user is admin
	token := r.Header.Get("Authorization")
	if token == "" {
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(map[string]string{"error": "unauthorized"})
		return
	}

	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil || !c.IsAdmin {
		w.WriteHeader(http.StatusForbidden)
		json.NewEncoder(w).Encode(map[string]string{"error": "admin access required"})
		return
	}

	var req PromoteUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "invalid request"})
		return
	}

	if req.Email == "" {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "email is required"})
		return
	}

	// Check if user exists
	var userID int64
	err = h.db.Get(&userID, "SELECT id FROM users WHERE email = $1", req.Email)
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		json.NewEncoder(w).Encode(map[string]string{"error": "user not found"})
		return
	}

	// Promote user to admin
	_, err = h.db.Exec("UPDATE users SET is_admin = true WHERE email = $1", req.Email)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "failed to promote user"})
		return
	}

	json.NewEncoder(w).Encode(map[string]string{"message": "User promoted to admin successfully"})
}

// RevokeAdminRequest shares the same shape as PromoteUserRequest
type RevokeAdminRequest struct {
	Email string `json:"email"`
}

// RevokeAdmin revokes admin access from a user (admin-only)
func (h *UserHandler) RevokeAdmin(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	// Require admin
	token := r.Header.Get("Authorization")
	if token == "" {
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(map[string]string{"error": "unauthorized"})
		return
	}

	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil || !c.IsAdmin {
		w.WriteHeader(http.StatusForbidden)
		json.NewEncoder(w).Encode(map[string]string{"error": "admin access required"})
		return
	}

	var req RevokeAdminRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "invalid request"})
		return
	}
	if strings.TrimSpace(req.Email) == "" {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "email is required"})
		return
	}

	// Get target user info
	var target struct {
		ID      int64  `db:"id"`
		Email   string `db:"email"`
		IsAdmin bool   `db:"is_admin"`
	}
	err = h.db.Get(&target, "SELECT id, email, is_admin FROM users WHERE email = $1", req.Email)
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		json.NewEncoder(w).Encode(map[string]string{"error": "user not found"})
		return
	}

	if !target.IsAdmin {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "user is not an admin"})
		return
	}

	// Ensure we are not revoking the last admin
	var adminCount int
	if err := h.db.Get(&adminCount, "SELECT COUNT(*) FROM users WHERE is_admin = true"); err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "database error"})
		return
	}
	if adminCount <= 1 {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{"error": "cannot revoke the last admin"})
		return
	}

	// Revoke
	if _, err := h.db.Exec("UPDATE users SET is_admin = false WHERE id = $1", target.ID); err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "failed to revoke admin"})
		return
	}

	json.NewEncoder(w).Encode(map[string]string{"message": "Admin access revoked successfully"})
}

type FileRow struct {
	ID             int       `db:"id" json:"-"`          // Hide internal ID
	Hash           *string   `db:"public_hash" json:"-"` // Handle NULL values
	Filename       string    `db:"filename" json:"filename"`
	OriginalSize   int64     `db:"original_size" json:"original_size"`
	UploadedSize   int64     `db:"uploaded_size" json:"uploaded_size"`
	UploadDate     time.Time `db:"upload_date" json:"upload_date"`
	Downloads      int       `db:"downloads" json:"downloads"`
	Mime           string    `db:"mime" json:"mime"`
	IsPublic       bool      `db:"is_public" json:"is_public"`
	Tags           string    `db:"tags" json:"-"` // Raw PostgreSQL array string
	TagsArray      []string  `json:"tags"`        // Processed array
	FolderID       *int      `db:"folder_id" json:"folder_id"`
	FolderName     *string   `db:"folder_name" json:"folder_name"`
	ReferenceCount int       `db:"reference_count" json:"reference_count"`
	// Computed field for JSON response
	FileHash string `json:"id"` // This will be set after processing
}

func (h *UserHandler) ListOwnFiles(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	var rows []FileRow
	err = h.db.Select(&rows, `
        SELECT f.id, f.public_hash, f.filename, f.original_size, f.uploaded_size, f.upload_date, f.downloads,
               f.mime, f.is_public, f.tags, f.folder_id, fo.name as folder_name, fc.reference_count
        FROM files f
        LEFT JOIN folders fo ON f.folder_id = fo.id
        LEFT JOIN file_content fc ON f.sha256 = fc.sha256
        WHERE f.owner_id = $1
        ORDER BY f.upload_date DESC LIMIT 200
    `, c.UserID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// Process PostgreSQL array format for tags and generate hashes for files without them
	for i := range rows {
		rows[i].TagsArray = parsePostgreSQLArray(rows[i].Tags)

		// Generate hash if file doesn't have one
		if rows[i].Hash == nil || *rows[i].Hash == "" {
			hash, err := utils.GenerateFileHash()
			if err != nil {
				fmt.Printf("Failed to generate hash for file %d: %v\n", rows[i].ID, err)
				// Use a fallback hash based on ID
				hash = fmt.Sprintf("fallback_%d", rows[i].ID)
			}

			// Update the database with the new hash
			_, err = h.db.Exec("UPDATE files SET public_hash = $1 WHERE id = $2", hash, rows[i].ID)
			if err != nil {
				fmt.Printf("Failed to update hash for file %d: %v\n", rows[i].ID, err)
			}

			rows[i].FileHash = hash
		} else {
			rows[i].FileHash = *rows[i].Hash
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(rows)
}

func (h *UserHandler) DeleteOwnFile(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	// Get file hash from query params
	fileHash := r.URL.Query().Get("id")
	if fileHash == "" {
		http.Error(w, "missing file hash", http.StatusBadRequest)
		return
	}

	// Validate hash format
	if !utils.ValidateHash(fileHash) {
		http.Error(w, "invalid file hash", http.StatusBadRequest)
		return
	}

	// Start transaction for atomic operations
	tx, err := h.db.Beginx()
	if err != nil {
		http.Error(w, "transaction error", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// Get file info including SHA256 for reference counting
	var fileInfo struct {
		ID             int64  `db:"id"`
		Sha256         string `db:"sha256"`
		ReferenceCount int    `db:"reference_count"`
	}
	err = tx.Get(&fileInfo,
		`SELECT f.id, f.sha256, fc.reference_count 
		 FROM files f 
		 JOIN file_content fc ON f.sha256 = fc.sha256 
		 WHERE f.public_hash = $1 AND f.owner_id = $2`,
		fileHash, c.UserID)
	if err != nil {
		http.Error(w, "file not found or not allowed", http.StatusForbidden)
		return
	}

	// Delete the file record
	res, err := tx.Exec(`DELETE FROM files WHERE public_hash = $1 AND owner_id = $2`, fileHash, c.UserID)
	if err != nil {
		http.Error(w, "db err", http.StatusInternalServerError)
		return
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		http.Error(w, "not found or not allowed", http.StatusForbidden)
		return
	}

	// Decrement reference count
	_, err = tx.Exec(
		"UPDATE file_content SET reference_count = reference_count - 1 WHERE sha256 = $1",
		fileInfo.Sha256,
	)
	if err != nil {
		http.Error(w, "reference count update error", http.StatusInternalServerError)
		return
	}

	// If reference count reaches 0, delete the actual file content and storage
	if fileInfo.ReferenceCount <= 1 {
		// Delete from file_content table
		_, err = tx.Exec("DELETE FROM file_content WHERE sha256 = $1", fileInfo.Sha256)
		if err != nil {
			http.Error(w, "file content deletion error", http.StatusInternalServerError)
			return
		}

		// Delete the actual file from storage
		err = h.store.Delete(fileInfo.Sha256)
		if err != nil {
			// Log the error but don't fail the transaction since DB is already updated
			// In production, you might want to use a proper logger
			fmt.Printf("Warning: Failed to delete file from storage: %v\n", err)
		}
	}

	// Commit transaction
	if err := tx.Commit(); err != nil {
		http.Error(w, "transaction commit error", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	w.Write([]byte(`{"ok":true}`))
}

// AdminDeleteFile allows an admin to delete ANY file by its public hash or numeric ID.
// DELETE /admin/files/delete?id=<hash|id>
func (h *UserHandler) AdminDeleteFile(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil || !c.IsAdmin {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}

	// id can be a hash or a numeric id
	idParam := r.URL.Query().Get("id")
	if idParam == "" {
		http.Error(w, "missing id", http.StatusBadRequest)
		return
	}

	// Start transaction
	tx, err := h.db.Beginx()
	if err != nil {
		http.Error(w, "transaction error", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// Resolve file by hash or id
	var fileInfo struct {
		ID             int64  `db:"id"`
		Sha256         string `db:"sha256"`
		ReferenceCount int    `db:"reference_count"`
	}

	if utils.ValidateHash(idParam) {
		// Lookup by public hash
		err = tx.Get(&fileInfo,
			`SELECT f.id, f.sha256, fc.reference_count
			 FROM files f JOIN file_content fc ON f.sha256 = fc.sha256
			 WHERE f.public_hash = $1`, idParam)
	} else {
		// Try numeric id
		var fid int64
		_, errConv := fmt.Sscanf(idParam, "%d", &fid)
		if errConv != nil {
			http.Error(w, "invalid id", http.StatusBadRequest)
			return
		}
		err = tx.Get(&fileInfo,
			`SELECT f.id, f.sha256, fc.reference_count
			 FROM files f JOIN file_content fc ON f.sha256 = fc.sha256
			 WHERE f.id = $1`, fid)
	}
	if err != nil {
		http.Error(w, "file not found", http.StatusNotFound)
		return
	}

	// Delete the file record by id
	_, err = tx.Exec(`DELETE FROM files WHERE id = $1`, fileInfo.ID)
	if err != nil {
		http.Error(w, "db err", http.StatusInternalServerError)
		return
	}

	// Decrement reference count
	_, err = tx.Exec(
		"UPDATE file_content SET reference_count = reference_count - 1 WHERE sha256 = $1",
		fileInfo.Sha256,
	)
	if err != nil {
		http.Error(w, "reference count update error", http.StatusInternalServerError)
		return
	}

	// If reference count reaches 0, delete the actual file content and storage
	if fileInfo.ReferenceCount <= 1 {
		// Delete from file_content table
		_, err = tx.Exec("DELETE FROM file_content WHERE sha256 = $1", fileInfo.Sha256)
		if err != nil {
			http.Error(w, "file content deletion error", http.StatusInternalServerError)
			return
		}

		// Delete the actual file from storage
		err = h.store.Delete(fileInfo.Sha256)
		if err != nil {
			fmt.Printf("Warning: Failed to delete file from storage: %v\n", err)
		}
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "transaction commit error", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	w.Write([]byte(`{"ok":true}`))
}
