package storage

import (
	"context"
	"io"
	"os"
	"path/filepath"
)

type LocalStorage struct {
	Base string
}

func NewLocalStorage(base string) (*LocalStorage, error) {
	if base == "" {
		base = "./data/storage"
	}
	if err := os.MkdirAll(base, 0755); err != nil {
		return nil, err
	}
	return &LocalStorage{Base: base}, nil
}

func (s *LocalStorage) PathForSHA(sha string) string {
	return filepath.Join(s.Base, sha)
}

// SaveIfNotExists writes the content to disk named by sha if it does not exist.
// Returns full path and size (bytes).
func (s *LocalStorage) SaveIfNotExists(ctx context.Context, sha string, r io.Reader) (string, int64, error) {
	path := s.PathForSHA(sha)
	// if exists, return size
	if fi, err := os.Stat(path); err == nil {
		return path, fi.Size(), nil
	}

	// write file
	f, err := os.Create(path)
	if err != nil {
		return "", 0, err
	}
	defer f.Close()

	n, err := io.Copy(f, r)
	if err != nil {
		// remove partial
		_ = os.Remove(path)
		return "", 0, err
	}
	return path, n, nil
}

// Exists
func (s *LocalStorage) Exists(sha string) bool {
	_, err := os.Stat(s.PathForSHA(sha))
	return err == nil
}

// Delete removes the file from storage
func (s *LocalStorage) Delete(sha string) error {
	path := s.PathForSHA(sha)
	return os.Remove(path)
}
