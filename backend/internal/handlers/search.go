package handlers

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"backend/internal/auth"
	"backend/internal/db"

	"github.com/jmoiron/sqlx"
)

type SearchHandler struct {
	db *sqlx.DB
}

func NewSearchHandler(db *sqlx.DB) *SearchHandler {
	return &SearchHandler{db: db}
}

func SearchFiles(w http.ResponseWriter, r *http.Request) {
	userID, err := auth.GetUserIDFromRequest(r)
	if err != nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	q := r.URL.Query()
	filename := q.Get("filename")
	owner := q.Get("owner")
	date := q.Get("date")
	mime := q.Get("mime")
	sizeMin := q.Get("size_min")
	sizeMax := q.Get("size_max")
	tags := q.Get("tags")
	folderID := q.Get("folder_id")
	includeShared := q.Get("include_shared") == "true"

	// Build base query - include own files and optionally shared files
	sql := `
		SELECT f.id, f.filename, u.email AS owner_email, f.original_size, f.uploaded_size, 
		       f.upload_date, f.downloads, f.mime, f.is_public, f.tags, f.folder_id,
		       fo.name as folder_name, f.reference_count
		FROM files f
		JOIN users u ON f.owner_id = u.id
		LEFT JOIN folders fo ON f.folder_id = fo.id
		WHERE f.owner_id = $1
	`
	args := []interface{}{userID}
	argIdx := 2

	// If including shared files, modify the query
	if includeShared {
		sql = `
			SELECT f.id, f.filename, u.email AS owner_email, f.original_size, f.uploaded_size, 
			       f.upload_date, f.downloads, f.mime, f.is_public, f.tags, f.folder_id,
			       fo.name as folder_name, f.reference_count
			FROM files f
			JOIN users u ON f.owner_id = u.id
			LEFT JOIN folders fo ON f.folder_id = fo.id
			WHERE (f.owner_id = $1 OR f.is_public = true OR EXISTS (
				SELECT 1 FROM file_shares fs WHERE fs.file_id = f.id AND fs.shared_with_user_id = $1
			) OR EXISTS (
				SELECT 1 FROM folder_shares fsh 
				WHERE fsh.folder_id = f.folder_id AND fsh.shared_with_user_id = $1
			))
		`
	}

	// Add filters
	if filename != "" {
		sql += " AND f.filename ILIKE $" + strconv.Itoa(argIdx)
		args = append(args, "%"+filename+"%")
		argIdx++
	}
	if owner != "" {
		sql += " AND u.email ILIKE $" + strconv.Itoa(argIdx)
		args = append(args, "%"+owner+"%")
		argIdx++
	}
	if date != "" {
		sql += " AND f.upload_date::date = $" + strconv.Itoa(argIdx)
		args = append(args, date)
		argIdx++
	}
	if mime != "" {
		sql += " AND f.mime ILIKE $" + strconv.Itoa(argIdx)
		args = append(args, "%"+mime+"%")
		argIdx++
	}
	if sizeMin != "" {
		if size, err := strconv.ParseInt(sizeMin, 10, 64); err == nil {
			sql += " AND f.original_size >= $" + strconv.Itoa(argIdx)
			args = append(args, size)
			argIdx++
		}
	}
	if sizeMax != "" {
		if size, err := strconv.ParseInt(sizeMax, 10, 64); err == nil {
			sql += " AND f.original_size <= $" + strconv.Itoa(argIdx)
			args = append(args, size)
			argIdx++
		}
	}
	if tags != "" {
		tagList := strings.Split(tags, ",")
		for i, tag := range tagList {
			if i == 0 {
				sql += " AND f.tags && $" + strconv.Itoa(argIdx)
			} else {
				sql += " AND f.tags && $" + strconv.Itoa(argIdx)
			}
			args = append(args, []string{strings.TrimSpace(tag)})
			argIdx++
		}
	}
	if folderID != "" {
		if fid, err := strconv.Atoi(folderID); err == nil {
			sql += " AND f.folder_id = $" + strconv.Itoa(argIdx)
			args = append(args, fid)
			argIdx++
		}
	}

	sql += " ORDER BY f.upload_date DESC"

	rows, err := db.DB.Query(sql, args...)
	if err != nil {
		http.Error(w, "DB error", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	files := []db.FileMeta{}
	for rows.Next() {
		var f struct {
			ID             int      `db:"id"`
			Filename       string   `db:"filename"`
			OwnerEmail     string   `db:"owner_email"`
			OriginalSize   int64    `db:"original_size"`
			UploadedSize   int64    `db:"uploaded_size"`
			UploadDate     string   `db:"upload_date"`
			Downloads      int64    `db:"downloads"`
			Mime           string   `db:"mime"`
			IsPublic       bool     `db:"is_public"`
			Tags           string   `db:"tags"` // Changed from []string to string
			FolderID       *int     `db:"folder_id"`
			FolderName     *string  `db:"folder_name"`
			ReferenceCount int      `db:"reference_count"`
		}
		
		if err := rows.Scan(&f.ID, &f.Filename, &f.OwnerEmail, &f.OriginalSize, &f.UploadedSize, 
			&f.UploadDate, &f.Downloads, &f.Mime, &f.IsPublic, &f.Tags, &f.FolderID, 
			&f.FolderName, &f.ReferenceCount); err != nil {
			http.Error(w, "Scan error", http.StatusInternalServerError)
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
		
		// Convert to FileMeta struct
		fileMeta := db.FileMeta{
			ID:             f.ID,
			Filename:       f.Filename,
			OwnerEmail:     f.OwnerEmail,
			OriginalSize:   f.OriginalSize,
			UploadedSize:   f.UploadedSize,
			UploadDate:     f.UploadDate,
			Downloads:      int(f.Downloads),
			Mime:           f.Mime,
			IsPublic:       f.IsPublic,
			Tags:           tags,
			FolderID:       f.FolderID,
			FolderName:     f.FolderName,
			ReferenceCount: f.ReferenceCount,
		}
		
		files = append(files, fileMeta)
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(files)
}
