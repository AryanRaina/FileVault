package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"

	"backend/internal/auth"
	"backend/internal/db"

	"github.com/jmoiron/sqlx"
)

type StatsHandler struct {
	db *sqlx.DB
}

func NewStatsHandler(db *sqlx.DB) *StatsHandler {
	return &StatsHandler{db: db}
}

func (h *StatsHandler) GetStorageStats(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	// Get storage statistics for the user
	// total_storage_used should sum file_content.size across DISTINCT content (sha256) the user owns
	var stats db.StorageStats
	err = h.db.Get(&stats, `
		WITH user_shas AS (
			SELECT DISTINCT sha256 FROM files WHERE owner_id = $1
		), used AS (
			SELECT COALESCE(SUM(fc.size), 0) AS used_bytes
			FROM file_content fc
			JOIN user_shas us ON us.sha256 = fc.sha256
		), orig AS (
			SELECT COALESCE(SUM(original_size), 0) AS original_bytes
			FROM files WHERE owner_id = $1
		)
		SELECT 
			used.used_bytes AS total_storage_used,
			orig.original_bytes AS original_storage_used,
			orig.original_bytes - used.used_bytes AS storage_savings,
			CASE 
				WHEN orig.original_bytes > 0 THEN 
					ROUND((((orig.original_bytes - used.used_bytes)::numeric) / orig.original_bytes::numeric * 100)::numeric, 2)
				ELSE 0 
			END AS storage_savings_percent
		FROM used, orig
	`, c.UserID)
	if err != nil {
		// If no rows found, initialize with zero values
		if err.Error() == "sql: no rows in result set" {
			stats = db.StorageStats{
				TotalStorageUsed:      0,
				OriginalStorageUsed:   0,
				StorageSavings:        0,
				StorageSavingsPercent: 0,
			}
		} else {
			http.Error(w, fmt.Sprintf("failed to get storage stats: %v", err), http.StatusInternalServerError)
			return
		}
	}

	// Get file count and deduplication info
	var fileCount, uniqueContentCount int
	err = h.db.Get(&fileCount, "SELECT COUNT(*) FROM files WHERE owner_id = $1", c.UserID)
	if err != nil {
		http.Error(w, fmt.Sprintf("failed to get file count: %v", err), http.StatusInternalServerError)
		return
	}

	err = h.db.Get(&uniqueContentCount, `
		SELECT COUNT(DISTINCT f.sha256) 
		FROM files f 
		WHERE f.owner_id = $1
	`, c.UserID)
	if err != nil {
		http.Error(w, fmt.Sprintf("failed to get unique content count: %v", err), http.StatusInternalServerError)
		return
	}

	// Calculate deduplication ratio safely
	var deduplicationRatio float64
	if uniqueContentCount > 0 {
		deduplicationRatio = float64(fileCount) / float64(uniqueContentCount)
	} else {
		deduplicationRatio = 0
	}

	response := map[string]interface{}{
		"storage_stats":        stats,
		"file_count":           fileCount,
		"unique_content_count": uniqueContentCount,
		"deduplication_ratio":  deduplicationRatio,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}

func (h *StatsHandler) GetGlobalStats(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil {
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(map[string]string{"error": "invalid token"})
		return
	}

	// Check if user is admin
	if !c.IsAdmin {
		w.WriteHeader(http.StatusForbidden)
		json.NewEncoder(w).Encode(map[string]string{"error": "admin access required"})
		return
	}

	// Get global storage statistics using individual queries for better error handling
	var totalFiles, totalUsers, publicFiles int
	var totalStorageUsed, originalStorageUsed, totalDownloads int64

	// Get basic counts
	err = h.db.Get(&totalFiles, "SELECT COUNT(*) FROM files")
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "failed to get file count"})
		return
	}

	err = h.db.Get(&totalUsers, "SELECT COUNT(*) FROM users")
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "failed to get user count"})
		return
	}

	// Count files that are publicly accessible: either file.is_public = true or the file is inside a public folder
	err = h.db.Get(&publicFiles, `
		SELECT COUNT(*)
		FROM files f
		LEFT JOIN folders fo ON f.folder_id = fo.id
		WHERE f.is_public = true OR (fo.public_hash IS NOT NULL)
	`)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "failed to get public file count"})
		return
	}

	// Get storage statistics
	err = h.db.Get(&originalStorageUsed, "SELECT COALESCE(SUM(original_size), 0) FROM files")
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "failed to get original storage"})
		return
	}

	err = h.db.Get(&totalStorageUsed, "SELECT COALESCE(SUM(size), 0) FROM file_content")
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "failed to get used storage"})
		return
	}

	err = h.db.Get(&totalDownloads, "SELECT COALESCE(SUM(downloads), 0) FROM files")
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{"error": "failed to get download count"})
		return
	}

	// Calculate savings
	storageSavings := originalStorageUsed - totalStorageUsed
	var savingsPercent float64
	if originalStorageUsed > 0 {
		savingsPercent = float64(storageSavings) / float64(originalStorageUsed) * 100
	}

	globalStats := map[string]interface{}{
		"total_files":             totalFiles,
		"total_users":             totalUsers,
		"total_storage_used":      totalStorageUsed,
		"original_storage_used":   originalStorageUsed,
		"storage_savings":         storageSavings,
		"storage_savings_percent": savingsPercent,
		"public_files":            publicFiles,
		"total_downloads":         totalDownloads,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(globalStats)
}

func (h *StatsHandler) GetFileStats(w http.ResponseWriter, r *http.Request) {
	token := r.Header.Get("Authorization")
	var t string
	fmt.Sscanf(token, "Bearer %s", &t)
	c, err := auth.ParseToken(t)
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return
	}

	fileID := r.URL.Query().Get("file_id")
	if fileID == "" {
		http.Error(w, "missing file id", http.StatusBadRequest)
		return
	}

	// Get detailed stats for a specific file
	var fileStats struct {
		ID             int      `json:"id"`
		Filename       string   `json:"filename"`
		OwnerEmail     string   `json:"owner_email"`
		OriginalSize   int64    `json:"original_size"`
		UploadedSize   int64    `json:"uploaded_size"`
		ReferenceCount int      `json:"reference_count"`
		Downloads      int      `json:"downloads"`
		IsPublic       bool     `json:"is_public"`
		UploadDate     string   `json:"upload_date"`
		Mime           string   `json:"mime"`
		Tags           []string `json:"tags"`
		StorageSavings int64    `json:"storage_savings"`
		SavingsPercent float64  `json:"savings_percent"`
	}

	err = h.db.Get(&fileStats, `
		SELECT 
			f.id, f.filename, u.email as owner_email, f.original_size, f.uploaded_size,
			fc.reference_count, f.downloads, f.is_public, f.upload_date, f.mime, f.tags,
			(f.original_size - fc.size) as storage_savings,
			CASE 
				WHEN f.original_size > 0 THEN 
					ROUND(((f.original_size - fc.size)::numeric / f.original_size::numeric * 100)::numeric, 2)
				ELSE 0 
			END as savings_percent
		FROM files f
		LEFT JOIN file_content fc ON f.sha256 = fc.sha256
		JOIN users u ON f.owner_id = u.id
		WHERE f.id = $1 AND (f.owner_id = $2 OR f.is_public = true OR EXISTS (
			SELECT 1 FROM file_shares fs WHERE fs.file_id = f.id AND fs.shared_with_user_id = $2
		))
	`, fileID, c.UserID)
	if err != nil {
		http.Error(w, "file not found or not accessible", http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(fileStats)
}
