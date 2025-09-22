package handlers

import (
	"backend/internal/storage"
	"backend/internal/utils"
	"net/http"

	"github.com/gorilla/mux"
	"github.com/jmoiron/sqlx"
)

type DownloadHandler struct {
	db    *sqlx.DB
	store *storage.LocalStorage
}

func NewDownloadHandler(db *sqlx.DB, s *storage.LocalStorage) *DownloadHandler {
	return &DownloadHandler{db: db, store: s}
}

// expects query param: ?id=<file hash>
func (h *DownloadHandler) Download(w http.ResponseWriter, r *http.Request) {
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

	var rec struct {
		ID          int64  `db:"id"`
		Filename    string `db:"filename"`
		StoragePath string `db:"storage_path"`
		Mime        string `db:"mime"`
	}

	err := h.db.Get(&rec, "SELECT id, filename, storage_path, mime FROM files WHERE public_hash=$1", fileHash)
	if err != nil {
		http.Error(w, "file not found", http.StatusNotFound)
		return
	}

	// increment download counter (best effort)
	_, _ = h.db.Exec("UPDATE files SET downloads = downloads + 1 WHERE public_hash=$1", fileHash)

	// Serve file
	w.Header().Set("Content-Disposition", "attachment; filename=\""+rec.Filename+"\"")
	if rec.Mime != "" {
		w.Header().Set("Content-Type", rec.Mime)
	}
	http.ServeFile(w, r, rec.StoragePath)
}

// PublicDownload allows downloading public files without authentication
// expects URL path: /public/files/{hash}
func (h *DownloadHandler) PublicDownload(w http.ResponseWriter, r *http.Request) {
	// Get file hash from URL path using Mux vars
	vars := mux.Vars(r)
	fileHash := vars["id"] // This is actually the hash now
	if fileHash == "" {
		http.Error(w, "missing file hash", http.StatusBadRequest)
		return
	}
	
	// Validate hash format
	if !utils.ValidateHash(fileHash) {
		http.Error(w, "invalid file hash", http.StatusBadRequest)
		return
	}

	var rec struct {
		ID          int64  `db:"id"`
		Filename    string `db:"filename"`
		StoragePath string `db:"storage_path"`
		Mime        string `db:"mime"`
		IsPublic    bool   `db:"is_public"`
	}

	// Check if file exists and is public
	err := h.db.Get(&rec, "SELECT id, filename, storage_path, mime, is_public FROM files WHERE public_hash=$1", fileHash)
	if err != nil {
		http.Error(w, "file not found", http.StatusNotFound)
		return
	}

	if !rec.IsPublic {
		http.Error(w, "file is not public", http.StatusForbidden)
		return
	}

	// Increment download counter (best effort)
	_, _ = h.db.Exec("UPDATE files SET downloads = downloads + 1 WHERE public_hash=$1", fileHash)

	// Serve file
	w.Header().Set("Content-Disposition", "attachment; filename=\""+rec.Filename+"\"")
	if rec.Mime != "" {
		w.Header().Set("Content-Type", rec.Mime)
	}
	http.ServeFile(w, r, rec.StoragePath)
}