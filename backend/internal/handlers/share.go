package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"backend/internal/auth"
	"backend/internal/utils"

	"github.com/jmoiron/sqlx"
)

type ShareHandler struct {
	db *sqlx.DB
}

func NewShareHandler(db *sqlx.DB) *ShareHandler {
	return &ShareHandler{db: db}
}

type ShareFileRequest struct {
	FileID          string `json:"file_id"` // Now using hash instead of int
	SharedWithEmail string `json:"shared_with_email,omitempty"`
	IsPublic        bool   `json:"is_public"`
}

type ShareFolderRequest struct {
	FolderID        int    `json:"folder_id"`
	SharedWithEmail string `json:"shared_with_email,omitempty"`
	IsPublic        bool   `json:"is_public"`
}

func (h *ShareHandler) ShareFile(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	c, err := auth.ValidateToken(token)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	var req ShareFileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}

	// Check if file exists and belongs to user, get actual file ID
	var fileInfo struct {
		ID      int `db:"id"`
		OwnerID int `db:"owner_id"`
	}
	err = h.db.Get(&fileInfo, "SELECT id, owner_id FROM files WHERE public_hash = $1", req.FileID)
	if err != nil || fileInfo.OwnerID != int(c.UserID) {
		http.Error(w, "file not found or not accessible", http.StatusForbidden)
		return
	}

	// Start transaction
	tx, err := h.db.Beginx()
	if err != nil {
		http.Error(w, "transaction error", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// Update file public status
	_, err = tx.Exec("UPDATE files SET is_public = $1 WHERE public_hash = $2", req.IsPublic, req.FileID)
	if err != nil {
		http.Error(w, "failed to update file visibility", http.StatusInternalServerError)
		return
	}

	// If sharing with specific user
	if req.SharedWithEmail != "" && !req.IsPublic {
		// Get user ID by email
		var sharedWithUserID int
		err = tx.Get(&sharedWithUserID, "SELECT id FROM users WHERE email = $1", req.SharedWithEmail)
		if err != nil {
			http.Error(w, "user not found", http.StatusBadRequest)
			return
		}

		// Insert or update share record
		_, err = tx.Exec(`
			INSERT INTO file_shares (file_id, shared_with_user_id, shared_by_user_id) 
			VALUES ($1, $2, $3) 
			ON CONFLICT (file_id, shared_with_user_id) DO UPDATE SET created_at = now()
		`, fileInfo.ID, sharedWithUserID, c.UserID)
		if err != nil {
			http.Error(w, "failed to create share", http.StatusInternalServerError)
			return
		}
	}

	// If making public, remove specific user shares
	if req.IsPublic {
		_, err = tx.Exec("DELETE FROM file_shares WHERE file_id = $1", fileInfo.ID)
		if err != nil {
			http.Error(w, "failed to remove specific shares", http.StatusInternalServerError)
			return
		}
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "transaction commit error", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	w.Write([]byte(`{"ok":true}`))
}

func (h *ShareHandler) ShareFolder(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	c, err := auth.ValidateToken(token)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	var req ShareFolderRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}

	// Check if folder exists and belongs to user
	var folderInfo struct {
		OwnerID    int     `db:"owner_id"`
		PublicHash *string `db:"public_hash"` // Use pointer to handle NULL values
	}

	err = h.db.Get(&folderInfo, "SELECT owner_id, public_hash FROM folders WHERE id = $1", req.FolderID)
	if err != nil {
		http.Error(w, "folder not found or not accessible", http.StatusForbidden)
		return
	}

	if folderInfo.OwnerID != int(c.UserID) {
		http.Error(w, "folder not found or not accessible", http.StatusForbidden)
		return
	}

	// Start transaction for atomic operations
	tx, err := h.db.Beginx()
	if err != nil {
		http.Error(w, "transaction error", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// Handle public sharing
	if req.IsPublic {
		// Generate public hash if it doesn't exist
		if folderInfo.PublicHash == nil || *folderInfo.PublicHash == "" {
			hash, err := utils.GenerateFolderHash()
			if err != nil {
				http.Error(w, "failed to generate hash", http.StatusInternalServerError)
				return
			}

			// Update folder with public hash
			_, err = tx.Exec("UPDATE folders SET public_hash = $1 WHERE id = $2", hash, req.FolderID)
			if err != nil {
				http.Error(w, "failed to make folder public", http.StatusInternalServerError)
				return
			}
		}

		// Remove specific user shares when making public
		_, err = tx.Exec("DELETE FROM folder_shares WHERE folder_id = $1", req.FolderID)
		if err != nil {
			http.Error(w, "failed to remove specific shares", http.StatusInternalServerError)
			return
		}
	} else if req.SharedWithEmail != "" {
		// Sharing with specific user
		fmt.Printf("DEBUG: ShareFolder - Sharing with email: %s\n", req.SharedWithEmail)

		// Get user ID by email
		var sharedWithUserID int
		err = tx.Get(&sharedWithUserID, "SELECT id FROM users WHERE email = $1", req.SharedWithEmail)
		if err != nil {
			http.Error(w, "user not found", http.StatusBadRequest)
			return
		}

		// Insert or update share record
		_, err = tx.Exec(`
			INSERT INTO folder_shares (folder_id, shared_with_user_id, shared_by_user_id) 
			VALUES ($1, $2, $3) 
			ON CONFLICT (folder_id, shared_with_user_id) DO UPDATE SET created_at = now()
		`, req.FolderID, sharedWithUserID, int(c.UserID))
		if err != nil {
			http.Error(w, "failed to create share", http.StatusInternalServerError)
			return
		}
	} else {
		// If no email provided and not public, remove all existing shares (make private)
		_, err = tx.Exec("DELETE FROM folder_shares WHERE folder_id = $1", req.FolderID)
		if err != nil {
			http.Error(w, "failed to update folder sharing", http.StatusInternalServerError)
			return
		}

		// Also remove public hash to make it private
		_, err = tx.Exec("UPDATE folders SET public_hash = NULL WHERE id = $1", req.FolderID)
		if err != nil {
			http.Error(w, "failed to make folder private", http.StatusInternalServerError)
			return
		}
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "transaction commit error", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	w.Write([]byte(`{"ok":true}`))
}

func (h *ShareHandler) ListSharedFolders(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	c, err := auth.ValidateToken(token)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	// Get folders shared with this user
	query := `
		SELECT f.id, f.name, f.owner_id, f.parent_id, f.created_at,
		       u.email as owner_email, fs.created_at as shared_at
		FROM folders f
		JOIN folder_shares fs ON f.id = fs.folder_id
		JOIN users u ON f.owner_id = u.id
		WHERE fs.shared_with_user_id = $1
		ORDER BY shared_at DESC
	`

	rows, err := h.db.Query(query, c.UserID)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "database error"})
		return
	}
	defer rows.Close()

	var folders []map[string]interface{}
	for rows.Next() {
		var f struct {
			ID         int    `db:"id"`
			Name       string `db:"name"`
			OwnerID    int    `db:"owner_id"`
			ParentID   *int   `db:"parent_id"`
			CreatedAt  string `db:"created_at"`
			OwnerEmail string `db:"owner_email"`
			SharedAt   string `db:"shared_at"`
		}

		err := rows.Scan(&f.ID, &f.Name, &f.OwnerID, &f.ParentID, &f.CreatedAt, &f.OwnerEmail, &f.SharedAt)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]string{"error": "scan error"})
			return
		}

		folders = append(folders, map[string]interface{}{
			"id": f.ID, "name": f.Name, "owner_id": f.OwnerID, "parent_id": f.ParentID,
			"created_at": f.CreatedAt, "owner_email": f.OwnerEmail, "shared_at": f.SharedAt,
		})
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(folders)
}

func (h *ShareHandler) ListSharedFiles(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	c, err := auth.ValidateToken(token)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	// Get files shared with this user (directly shared files, public files, and files from shared folders)
	query := `
		SELECT f.id, f.filename, f.original_size, f.uploaded_size, f.upload_date, f.downloads, f.mime, f.is_public, f.tags,
		       u.email as owner_email, fs.created_at as shared_at, f.folder_id, fo.name as folder_name
		FROM files f
		JOIN file_shares fs ON f.id = fs.file_id
		JOIN users u ON f.owner_id = u.id
		LEFT JOIN folders fo ON f.folder_id = fo.id
		WHERE fs.shared_with_user_id = $1
		UNION
		SELECT f.id, f.filename, f.original_size, f.uploaded_size, f.upload_date, f.downloads, f.mime, f.is_public, f.tags,
		       u.email as owner_email, f.upload_date as shared_at, f.folder_id, fo.name as folder_name
		FROM files f
		JOIN users u ON f.owner_id = u.id
		LEFT JOIN folders fo ON f.folder_id = fo.id
		WHERE f.is_public = true
		UNION
		SELECT f.id, f.filename, f.original_size, f.uploaded_size, f.upload_date, f.downloads, f.mime, f.is_public, f.tags,
		       u.email as owner_email, fsh.created_at as shared_at, f.folder_id, fo.name as folder_name
		FROM files f
		JOIN users u ON f.owner_id = u.id
		LEFT JOIN folders fo ON f.folder_id = fo.id
		JOIN folder_shares fsh ON f.folder_id = fsh.folder_id
		WHERE fsh.shared_with_user_id = $1
		ORDER BY shared_at DESC
	`

	rows, err := h.db.Query(query, c.UserID)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "database error"})
		return
	}
	defer rows.Close()

	var files []map[string]interface{}
	for rows.Next() {
		var f struct {
			ID           int     `db:"id"`
			Filename     string  `db:"filename"`
			OriginalSize int64   `db:"original_size"`
			UploadedSize int64   `db:"uploaded_size"`
			UploadDate   string  `db:"upload_date"`
			Downloads    int64   `db:"downloads"`
			Mime         string  `db:"mime"`
			IsPublic     bool    `db:"is_public"`
			Tags         string  `db:"tags"` // Changed from []string to string to handle PostgreSQL array
			OwnerEmail   string  `db:"owner_email"`
			SharedAt     string  `db:"shared_at"`
			FolderID     *int    `db:"folder_id"`
			FolderName   *string `db:"folder_name"`
		}
		err := rows.Scan(&f.ID, &f.Filename, &f.OriginalSize, &f.UploadedSize, &f.UploadDate,
			&f.Downloads, &f.Mime, &f.IsPublic, &f.Tags, &f.OwnerEmail, &f.SharedAt, &f.FolderID, &f.FolderName)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]string{"error": "scan error"})
			return
		}

		// Parse PostgreSQL array format to slice
		var tags []string
		if f.Tags != "" && f.Tags != "{}" {
			// Remove curly braces and split by comma
			tagsStr := f.Tags[1 : len(f.Tags)-1] // Remove { and }
			if tagsStr != "" {
				// Split by comma and trim quotes
				tagParts := strings.Split(tagsStr, ",")
				for _, tag := range tagParts {
					tag = strings.TrimSpace(tag)
					if tag != "" {
						// Remove surrounding quotes if present
						if len(tag) >= 2 && tag[0] == '"' && tag[len(tag)-1] == '"' {
							tag = tag[1 : len(tag)-1]
						}
						tags = append(tags, tag)
					}
				}
			}
		}

		files = append(files, map[string]interface{}{
			"id": f.ID, "filename": f.Filename, "original_size": f.OriginalSize,
			"uploaded_size": f.UploadedSize, "upload_date": f.UploadDate, "downloads": f.Downloads,
			"mime": f.Mime, "is_public": f.IsPublic, "tags": tags, "owner_email": f.OwnerEmail,
			"shared_at": f.SharedAt, "folder_id": f.FolderID, "folder_name": f.FolderName,
		})
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(files)
}

func (h *ShareHandler) UnshareFile(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	c, err := auth.ValidateToken(token)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	var req struct {
		FileID string `json:"file_id"` // Now using hash instead of int
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}

	if req.FileID == "" {
		http.Error(w, "missing file hash", http.StatusBadRequest)
		return
	}

	// Validate hash format
	if !utils.ValidateHash(req.FileID) {
		http.Error(w, "invalid file hash", http.StatusBadRequest)
		return
	}

	// Check if file belongs to user and get the actual file ID
	var fileInfo struct {
		ID      int `db:"id"`
		OwnerID int `db:"owner_id"`
	}
	err = h.db.Get(&fileInfo, "SELECT id, owner_id FROM files WHERE public_hash = $1", req.FileID)
	if err != nil {
		http.Error(w, "file not found or not accessible", http.StatusForbidden)
		return
	}
	if fileInfo.OwnerID != int(c.UserID) {
		http.Error(w, "file not found or not accessible", http.StatusForbidden)
		return
	}

	// Make file private and remove all shares
	_, err = h.db.Exec("UPDATE files SET is_public = false WHERE id = $1", fileInfo.ID)
	if err != nil {
		http.Error(w, "failed to unshare file", http.StatusInternalServerError)
		return
	}

	_, err = h.db.Exec("DELETE FROM file_shares WHERE file_id = $1", fileInfo.ID)
	if err != nil {
		http.Error(w, "failed to unshare file", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	w.Write([]byte(`{"ok":true}`))
}

// GetPublicFileLink returns a shareable public link for a file
func (h *ShareHandler) GetPublicFileLink(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	c, err := auth.ValidateToken(token)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	var req struct {
		FileID string `json:"file_id"` // Now using hash instead of int
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}

	if req.FileID == "" {
		http.Error(w, "missing file hash", http.StatusBadRequest)
		return
	}

	// Validate hash format
	if !utils.ValidateHash(req.FileID) {
		http.Error(w, "invalid file hash", http.StatusBadRequest)
		return
	}

	// Check if file exists and belongs to user
	var fileInfo struct {
		ID         int    `db:"id"`
		Filename   string `db:"filename"`
		IsPublic   bool   `db:"is_public"`
		PublicHash string `db:"public_hash"`
	}

	// Check if file belongs to user using hash
	err = h.db.Get(&fileInfo, "SELECT id, filename, is_public, public_hash FROM files WHERE public_hash = $1 AND owner_id = $2", req.FileID, c.UserID)
	if err != nil {
		// Log the error for debugging
		fmt.Printf("DEBUG: File query failed - FileHash: %s, UserID: %d, Error: %v\n", req.FileID, c.UserID, err)
		http.Error(w, "file not found or not accessible", http.StatusForbidden)
		return
	}

	// Generate hash if not exists
	var publicHash string
	if fileInfo.PublicHash == "" {
		hash, err := utils.GenerateFileHash()
		if err != nil {
			http.Error(w, "failed to generate hash", http.StatusInternalServerError)
			return
		}
		publicHash = hash

		// Update file with hash and make public
		_, err = h.db.Exec("UPDATE files SET is_public = true, public_hash = $1 WHERE public_hash = $2", publicHash, req.FileID)
		if err != nil {
			http.Error(w, "failed to make file public", http.StatusInternalServerError)
			return
		}
	} else {
		publicHash = fileInfo.PublicHash

		// Make file public if not already
		if !fileInfo.IsPublic {
			_, err = h.db.Exec("UPDATE files SET is_public = true WHERE public_hash = $1", req.FileID)
			if err != nil {
				http.Error(w, "failed to make file public", http.StatusInternalServerError)
				return
			}
		}
	}

	// Generate public link using hash
	publicLink := fmt.Sprintf("/public/files/%s", publicHash)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"ok":          true,
		"public_link": publicLink,
		"file_id":     req.FileID,
		"filename":    fileInfo.Filename,
	})
}

// GetPublicFolderLink returns a shareable public link for a folder
func (h *ShareHandler) GetPublicFolderLink(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	c, err := auth.ValidateToken(token)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	var req struct {
		FolderID int `json:"folder_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}

	// Check if folder exists and belongs to user
	var folderInfo struct {
		ID         int     `db:"id"`
		Name       string  `db:"name"`
		PublicHash *string `db:"public_hash"` // Use pointer to handle NULL values
	}

	fmt.Printf("DEBUG: GetPublicFolderLink - Looking for folder ID %d owned by user ID %d\n", req.FolderID, c.UserID)

	err = h.db.Get(&folderInfo, "SELECT id, name, public_hash FROM folders WHERE id = $1 AND owner_id = $2", req.FolderID, c.UserID)
	if err != nil {
		fmt.Printf("DEBUG: GetPublicFolderLink - Folder query failed: %v\n", err)

		// Let's also check if the folder exists at all
		var exists bool
		checkErr := h.db.Get(&exists, "SELECT EXISTS(SELECT 1 FROM folders WHERE id = $1)", req.FolderID)
		if checkErr == nil {
			fmt.Printf("DEBUG: GetPublicFolderLink - Folder ID %d exists: %t\n", req.FolderID, exists)
			if exists {
				var actualOwner int
				ownerErr := h.db.Get(&actualOwner, "SELECT owner_id FROM folders WHERE id = $1", req.FolderID)
				if ownerErr == nil {
					fmt.Printf("DEBUG: GetPublicFolderLink - Folder ID %d is owned by user ID %d (not %d)\n", req.FolderID, actualOwner, c.UserID)
				}
			}
		}

		http.Error(w, "folder not found or not accessible", http.StatusForbidden)
		return
	}

	// Generate hash if not exists
	var publicHash string
	if folderInfo.PublicHash == nil || *folderInfo.PublicHash == "" {
		hash, err := utils.GenerateFolderHash()
		if err != nil {
			http.Error(w, "failed to generate hash", http.StatusInternalServerError)
			return
		}
		publicHash = hash

		// Update folder with hash
		_, err = h.db.Exec("UPDATE folders SET public_hash = $1 WHERE id = $2", publicHash, req.FolderID)
		if err != nil {
			http.Error(w, "failed to generate folder hash", http.StatusInternalServerError)
			return
		}
	} else {
		publicHash = *folderInfo.PublicHash
	}

	// Generate public link using hash
	publicLink := fmt.Sprintf("/public/folders/%s", publicHash)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"ok":          true,
		"public_link": publicLink,
		"folder_id":   req.FolderID,
		"folder_name": folderInfo.Name,
		"folder_hash": publicHash,
	})
}
