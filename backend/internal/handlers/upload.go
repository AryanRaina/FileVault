package handlers

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strings"

	"backend/internal/auth"
	"backend/internal/quota"
	"backend/internal/storage"
	"backend/internal/utils"

	"github.com/jmoiron/sqlx"
)

type UploadHandler struct {
	db    *sqlx.DB
	store *storage.LocalStorage
}

type UploadRequest struct {
	FolderID *int     `json:"folder_id"`
	Tags     []string `json:"tags"`
	IsPublic bool     `json:"is_public"`
}

func NewUploadHandler(db *sqlx.DB, s *storage.LocalStorage) *UploadHandler {
	return &UploadHandler{db: db, store: s}
}

// validateMimeType enforces a strict mapping between extension and detected content-type.
// Unknown extensions are rejected. For Office OpenXML formats, we require ZIP signature.
func validateMimeType(filename string, data []byte) error {
	detectedMime := http.DetectContentType(data)
	ext := strings.ToLower(filepath.Ext(filename))

	// Strict allowlist of extensions to MIME types
	mimeMap := map[string][]string{
		".jpg":  {"image/jpeg"},
		".jpeg": {"image/jpeg"},
		".png":  {"image/png"},
		".gif":  {"image/gif"},
		".pdf":  {"application/pdf"},
		".doc":  {"application/msword"},
		".docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
		".xlsx": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
		".pptx": {"application/vnd.openxmlformats-officedocument.presentationml.presentation"},
		".txt":  {"text/plain"},
		".zip":  {"application/zip"},
		".mp4":  {"video/mp4"},
		".mp3":  {"audio/mpeg"},
		".wav":  {"audio/wav", "audio/wave"},
		".avi":  {"video/x-msvideo"},
		".mov":  {"video/quicktime"},
		".json": {"application/json"},
		".xml":  {"application/xml", "text/xml"},
		".csv":  {"text/csv"},
	}

	expectedMimes, exists := mimeMap[ext]
	if !exists {
		return fmt.Errorf("unsupported file extension: %s", ext)
	}

	// Special handling: Office OpenXML formats must be ZIP-based; many detectors report application/zip
	if ext == ".docx" || ext == ".xlsx" || ext == ".pptx" {
		if !(len(data) >= 4 && data[0] == 'P' && data[1] == 'K') {
			return fmt.Errorf("invalid %s file: missing ZIP signature", ext)
		}
		// Accept either the specific Office MIME or application/zip
		if detectedMime == "application/zip" {
			return nil
		}
	}

	for _, expected := range expectedMimes {
		if detectedMime == expected {
			return nil
		}
	}

	return fmt.Errorf("MIME type mismatch: detected %s, expected one of %v for extension %s", detectedMime, expectedMimes, ext)
}

// Supports single or multiple file fields. Uses "file" field by default.
func (h *UploadHandler) Upload(w http.ResponseWriter, r *http.Request) {
	// token is expected in Authorization header (main also checks, but do it here again)
	tokenHdr := r.Header.Get("Authorization")
	if tokenHdr == "" {
		http.Error(w, "missing auth", http.StatusUnauthorized)
		return
	}
	var t string
	_, _ = fmt.Sscanf(tokenHdr, "Bearer %s", &t)
	claims, err := auth.ParseToken(t)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}
	uid := claims.UserID

	if err := r.ParseMultipartForm(200 << 20); err != nil { // up to 200MB form
		http.Error(w, "bad multipart form", http.StatusBadRequest)
		return
	}

	files := r.MultipartForm.File["file"]
	if len(files) == 0 {
		// try any file field
		for _, v := range r.MultipartForm.File {
			files = append(files, v...)
		}
	}

	// Parse upload metadata from form
	var uploadReq UploadRequest
	if metadataStr := r.FormValue("metadata"); metadataStr != "" {
		if err := json.Unmarshal([]byte(metadataStr), &uploadReq); err != nil {
			http.Error(w, "invalid metadata", http.StatusBadRequest)
			return
		}
	}

	var results []map[string]interface{}

	for _, fh := range files {
		f, err := fh.Open()
		if err != nil {
			http.Error(w, "cannot open file", http.StatusBadRequest)
			return
		}
		// read into memory (simple)
		var buf bytes.Buffer
		n, err := io.Copy(&buf, f)
		f.Close()
		if err != nil {
			http.Error(w, "read error", http.StatusInternalServerError)
			return
		}

		data := buf.Bytes()
		sum := sha256.Sum256(data)
		sha := hex.EncodeToString(sum[:])

		// Validate MIME type
		if err := validateMimeType(fh.Filename, data); err != nil {
			http.Error(w, "MIME validation failed: "+err.Error(), http.StatusBadRequest)
			return
		}

		// Check if content already exists in file_content table
		var existingContent struct {
			ReferenceCount int `db:"reference_count"`
		}
		err = h.db.Get(&existingContent, "SELECT reference_count FROM file_content WHERE sha256=$1", sha)
		isNewContent := err != nil

		// if this is new content, check quota
		if isNewContent {
			used, err := quota.GetUsed(uid)
			if err != nil {
				http.Error(w, "quota check error", http.StatusInternalServerError)
				return
			}
			limit, err := quota.GetLimit(uid)
			if err != nil {
				http.Error(w, "quota limit error", http.StatusInternalServerError)
				return
			}
			if used+int64(n) > limit {
				// Return detailed quota information as JSON
				quotaInfo := map[string]interface{}{
					"error":              "quota exceeded",
					"quota_used":         used,
					"quota_limit":        limit,
					"file_size":          int64(n),
					"quota_remaining":    limit - used,
					"quota_used_percent": float64(used) / float64(limit) * 100,
				}
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusPaymentRequired)
				json.NewEncoder(w).Encode(quotaInfo)
				return
			}
		}

		// Start transaction for atomic operations
		tx, err := h.db.Beginx()
		if err != nil {
			http.Error(w, "transaction error", http.StatusInternalServerError)
			return
		}
		defer tx.Rollback()

		// Handle file content storage and reference counting
		if isNewContent {
			// Save to storage
			_, _, err := h.store.SaveIfNotExists(context.Background(), sha, bytes.NewReader(data))
			if err != nil {
				http.Error(w, "storage error: "+err.Error(), http.StatusInternalServerError)
				return
			}

			// Insert into file_content table
			_, err = tx.Exec(
				`INSERT INTO file_content (sha256, storage_path, size, reference_count) 
				 VALUES ($1, $2, $3, 1)`,
				sha, h.store.PathForSHA(sha), int64(len(data)),
			)
			if err != nil {
				http.Error(w, "file_content insert error: "+err.Error(), http.StatusInternalServerError)
				return
			}
		} else {
			// Increment reference count for existing content
			_, err = tx.Exec(
				"UPDATE file_content SET reference_count = reference_count + 1 WHERE sha256 = $1",
				sha,
			)
			if err != nil {
				http.Error(w, "reference count update error: "+err.Error(), http.StatusInternalServerError)
				return
			}
		}

		// detect mime
		mime := http.DetectContentType(data)

		// Generate file hash for secure access
		fileHash, err := utils.GenerateFileHash()
		if err != nil {
			http.Error(w, "failed to generate file hash: "+err.Error(), http.StatusInternalServerError)
			return
		}

		// insert file metadata
		var id int64
		err = tx.QueryRowx(
			`INSERT INTO files (filename, owner_id, folder_id, sha256, storage_path, original_size, uploaded_size, mime, is_public, tags, reference_count, public_hash)
			 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1,$11) RETURNING id`,
			fh.Filename, uid, uploadReq.FolderID, sha, h.store.PathForSHA(sha),
			int64(len(data)), int64(len(data)), mime, uploadReq.IsPublic, uploadReq.Tags, fileHash,
		).Scan(&id)
		if err != nil {
			http.Error(w, "db insert error: "+err.Error(), http.StatusInternalServerError)
			return
		}

		// Commit transaction
		if err := tx.Commit(); err != nil {
			http.Error(w, "transaction commit error: "+err.Error(), http.StatusInternalServerError)
			return
		}

		results = append(results, map[string]interface{}{
			"hash":            fileHash,
			"filename":        fh.Filename,
			"sha256":          sha,
			"original_size":   len(data),
			"uploaded_size":   len(data),
			"dedup":           !isNewContent,
			"reference_count": existingContent.ReferenceCount + 1,
			"mime":            mime,
			"is_public":       uploadReq.IsPublic,
			"tags":            uploadReq.Tags,
		})
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(results)
}
