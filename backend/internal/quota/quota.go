package quota

import (
	"database/sql"

	"github.com/jmoiron/sqlx"
)

var db *sqlx.DB

const DefaultLimit = int64(10 * 1024 * 1024) // 10 MB

func Init(d *sqlx.DB) {
	db = d
}

// GetLimit returns quota limit for user (default if not present)
func GetLimit(userID int64) (int64, error) {
	var limit sql.NullInt64
	err := db.Get(&limit, "SELECT limit_bytes FROM quotas WHERE user_id=$1", userID)
	if err != nil {
		if err == sql.ErrNoRows {
			return DefaultLimit, nil
		}
		return 0, err
	}
	if !limit.Valid {
		return DefaultLimit, nil
	}
	return limit.Int64, nil
}

// GetUsed returns sum of original_size for the user's files
func GetUsed(userID int64) (int64, error) {
	var used sql.NullInt64
	err := db.Get(&used, "SELECT COALESCE(SUM(original_size),0) FROM files WHERE owner_id=$1", userID)
	if err != nil {
		return 0, err
	}
	if !used.Valid {
		return 0, nil
	}
	return used.Int64, nil
}
