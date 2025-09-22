package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"backend/internal/auth"
	"backend/internal/utils"

	"github.com/gorilla/mux"
	"github.com/jmoiron/sqlx"
)

type FolderHandler struct {
	db *sqlx.DB
}

func NewFolderHandler(db *sqlx.DB) *FolderHandler {
	return &FolderHandler{db: db}
}

type CreateFolderRequest struct {
	Name     string `json:"name"`
	ParentID *int   `json:"parent_id"`
}

type FolderResponse struct {
	ID         int     `json:"id" db:"id"`
	Name       string  `json:"name" db:"name"`
	OwnerID    int     `json:"owner_id" db:"owner_id"`
	ParentID   *int    `json:"parent_id" db:"parent_id"`
	CreatedAt  string  `json:"created_at" db:"created_at"`
	PublicHash *string `json:"public_hash" db:"public_hash"`
	Files      []int   `json:"files,omitempty"`
	Subfolders []int   `json:"subfolders,omitempty"`
}

// --- helper for JSON error responses ---
func writeJSONError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{
		"error": message,
	})
}

// POST /folders
func (h *FolderHandler) CreateFolder(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil {
		writeJSONError(w, http.StatusUnauthorized, "invalid token")
		return
	}

	var req CreateFolderRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Name == "" {
		writeJSONError(w, http.StatusBadRequest, "folder name required")
		return
	}

	// Check parent ownership
	if req.ParentID != nil {
		var parentOwnerID int
		err := h.db.Get(&parentOwnerID, "SELECT owner_id FROM folders WHERE id=$1", *req.ParentID)
		if err != nil || parentOwnerID != int(c.UserID) {
			writeJSONError(w, http.StatusBadRequest, "parent folder not found or not accessible")
			return
		}
	}

	var folder FolderResponse
	err = h.db.QueryRowx(
		`INSERT INTO folders (name, owner_id, parent_id, created_at)
		 VALUES ($1, $2, $3, NOW()) RETURNING id, name, owner_id, parent_id, created_at`,
		req.Name, c.UserID, req.ParentID,
	).StructScan(&folder)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "failed to create folder: "+err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(folder)
}

// GET /folders?parent_id=...
func (h *FolderHandler) ListFolders(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil {
		writeJSONError(w, http.StatusUnauthorized, "invalid token")
		return
	}

	parentID := r.URL.Query().Get("parent_id")
	var folders []FolderResponse
	if parentID == "" || parentID == "null" {
		err = h.db.Select(&folders, `SELECT id, name, owner_id, parent_id, created_at, public_hash 
		                              FROM folders WHERE owner_id=$1 AND parent_id IS NULL 
		                              ORDER BY name`, c.UserID)
	} else {
		pid, errConv := strconv.Atoi(parentID)
		if errConv != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid parent_id")
			return
		}
		err = h.db.Select(&folders, `SELECT id, name, owner_id, parent_id, created_at, public_hash 
		                              FROM folders WHERE owner_id=$1 AND parent_id=$2 
		                              ORDER BY name`, c.UserID, pid)
	}
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "database error: "+err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(folders)
}

// DELETE /folders/{id}
func (h *FolderHandler) DeleteFolder(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil {
		writeJSONError(w, http.StatusUnauthorized, "invalid token")
		return
	}

	vars := mux.Vars(r)
	folderID := vars["id"]
	if folderID == "" {
		writeJSONError(w, http.StatusBadRequest, "missing folder id")
		return
	}

	// Check ownership
	var ownerID int
	err = h.db.Get(&ownerID, "SELECT owner_id FROM folders WHERE id=$1", folderID)
	if err != nil || ownerID != int(c.UserID) {
		writeJSONError(w, http.StatusForbidden, "folder not found or not accessible")
		return
	}

	// Check non-empty
	var fileCount, subfolderCount int
	_ = h.db.Get(&fileCount, "SELECT COUNT(*) FROM files WHERE folder_id=$1", folderID)
	_ = h.db.Get(&subfolderCount, "SELECT COUNT(*) FROM folders WHERE parent_id=$1", folderID)

	if fileCount > 0 || subfolderCount > 0 {
		writeJSONError(w, http.StatusBadRequest, "cannot delete non-empty folder")
		return
	}

	// Delete
	_, err = h.db.Exec("DELETE FROM folders WHERE id=$1 AND owner_id=$2", folderID, c.UserID)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "failed to delete folder: "+err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

// PublicListFolder allows listing files in a public folder without authentication
// expects URL path: /public/folders/{hash}
func (h *FolderHandler) PublicListFolder(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	folderIdentifier := vars["id"] // This could be hash or ID for backward compatibility
	if folderIdentifier == "" {
		writeJSONError(w, http.StatusBadRequest, "missing folder identifier")
		return
	}

	var folder struct {
		ID        int    `db:"id"`
		Name      string `db:"name"`
		OwnerID   int    `db:"owner_id"`
		CreatedAt string `db:"created_at"`
	}

	// Try as hash first, then as ID for backward compatibility
	var err error
	if utils.ValidateHash(folderIdentifier) {
		// It's a hash
		err = h.db.Get(&folder, "SELECT id, name, owner_id, created_at FROM folders WHERE public_hash = $1", folderIdentifier)
	} else {
		// Try as numeric ID for backward compatibility
		err = h.db.Get(&folder, "SELECT id, name, owner_id, created_at FROM folders WHERE id = $1", folderIdentifier)
	}

	if err != nil {
		writeJSONError(w, http.StatusNotFound, "folder not found")
		return
	}

	// Get public files in this folder
	type PublicFile struct {
		PublicHash   string `db:"public_hash" json:"id"` // Use public_hash as the ID for frontend
		Filename     string `db:"filename" json:"filename"`
		OriginalSize int64  `db:"original_size" json:"original_size"`
		UploadedSize int64  `db:"uploaded_size" json:"uploaded_size"`
		UploadDate   string `db:"upload_date" json:"upload_date"`
		Downloads    int64  `db:"downloads" json:"downloads"`
		Mime         string `db:"mime" json:"mime"`
		Tags         string `db:"tags" json:"tags"`
		OwnerEmail   string `db:"owner_email" json:"owner_email"`
	}

	var publicFiles []PublicFile
	err = h.db.Select(&publicFiles, `
		SELECT f.public_hash, f.filename, f.original_size, f.uploaded_size, f.upload_date, 
		       f.downloads, f.mime, f.tags, u.email as owner_email
		FROM files f
		JOIN users u ON f.owner_id = u.id
		WHERE f.folder_id = $1 AND f.is_public = true AND f.public_hash IS NOT NULL
		ORDER BY f.upload_date DESC
	`, folder.ID)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "database error: "+err.Error())
		return
	}

	// Convert to map format for JSON response
	var files []map[string]interface{}
	for _, file := range publicFiles {
		// Parse PostgreSQL array format to slice
		var tags []string
		if file.Tags != "" && file.Tags != "{}" {
			// Remove curly braces and split by comma
			tagsStr := file.Tags[1 : len(file.Tags)-1] // Remove { and }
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
			"id":            file.PublicHash,
			"filename":      file.Filename,
			"original_size": file.OriginalSize,
			"uploaded_size": file.UploadedSize,
			"upload_date":   file.UploadDate,
			"downloads":     file.Downloads,
			"mime":          file.Mime,
			"tags":          tags,
			"owner_email":   file.OwnerEmail,
		})
	}

	// Get public subfolders (folders that contain public files)
	type PublicSubfolder struct {
		ID         int    `db:"id" json:"id"`
		Name       string `db:"name" json:"name"`
		CreatedAt  string `db:"created_at" json:"created_at"`
		OwnerEmail string `db:"owner_email" json:"owner_email"`
	}

	var publicSubfolders []PublicSubfolder
	err = h.db.Select(&publicSubfolders, `
		SELECT DISTINCT f.id, f.name, f.created_at, u.email as owner_email
		FROM folders f
		JOIN users u ON f.owner_id = u.id
		JOIN files fi ON f.id = fi.folder_id
		WHERE f.parent_id = $1 AND fi.is_public = true
		ORDER BY f.name
	`, folder.ID)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "database error: "+err.Error())
		return
	}

	// Convert to map format for JSON response
	var subfolders []map[string]interface{}
	for _, subfolder := range publicSubfolders {
		subfolders = append(subfolders, map[string]interface{}{
			"id":          subfolder.ID,
			"name":        subfolder.Name,
			"created_at":  subfolder.CreatedAt,
			"owner_email": subfolder.OwnerEmail,
		})
	}

	// Ensure arrays are never null
	if files == nil {
		files = []map[string]interface{}{}
	}
	if subfolders == nil {
		subfolders = []map[string]interface{}{}
	}

	response := map[string]interface{}{
		"folder": map[string]interface{}{
			"id":         folder.ID,
			"name":       folder.Name,
			"owner_id":   folder.OwnerID,
			"created_at": folder.CreatedAt,
		},
		"files":      files,
		"subfolders": subfolders,
		"is_public":  true,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}
