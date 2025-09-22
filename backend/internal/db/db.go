package db

import (
	"fmt"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/jmoiron/sqlx"
	"github.com/joho/godotenv"
)

var DB *sqlx.DB

type FileMeta struct {
	ID           int      `json:"id"`
	Filename     string   `json:"filename"`
	OwnerEmail   string   `json:"owner_email"`
	OriginalSize int64    `json:"original_size"`
	UploadedSize int64    `json:"uploaded_size"`
	UploadDate   string   `json:"upload_date"`
	Downloads    int      `json:"downloads"`
	Mime         string   `json:"mime"`
	IsPublic     bool     `json:"is_public"`
	Tags         []string `json:"tags"`
	FolderID     *int     `json:"folder_id"`
	FolderName   *string  `json:"folder_name"`
	ReferenceCount int    `json:"reference_count"`
}

type Folder struct {
	ID       int     `json:"id"`
	Name     string  `json:"name"`
	OwnerID  int     `json:"owner_id"`
	ParentID *int    `json:"parent_id"`
	CreatedAt string `json:"created_at"`
}

type FileShare struct {
	ID              int    `json:"id"`
	FileID          int    `json:"file_id"`
	SharedWithUserID *int   `json:"shared_with_user_id"`
	SharedByUserID  int    `json:"shared_by_user_id"`
	CreatedAt       string `json:"created_at"`
}

type StorageStats struct {
	TotalStorageUsed     int64   `json:"total_storage_used" db:"total_storage_used"`
	OriginalStorageUsed  int64   `json:"original_storage_used" db:"original_storage_used"`
	StorageSavings       int64   `json:"storage_savings" db:"storage_savings"`
	StorageSavingsPercent float64 `json:"storage_savings_percent" db:"storage_savings_percent"`
}

// Init connects to DB using DATABASE_URL env var
func Init() error {

	_ = godotenv.Load()

	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return fmt.Errorf("DATABASE_URL not set")
	}
	d, err := sqlx.Connect("pgx", url)
	if err != nil {
		return err
	}
	DB = d
	return nil
}

func Close() {
	if DB != nil {
		_ = DB.Close()
	}
}

// RunMigrationSQL executes raw SQL migrations (simple)
func RunMigrationSQL(sql string) error {
	_, err := DB.Exec(sql)
	return err
}
