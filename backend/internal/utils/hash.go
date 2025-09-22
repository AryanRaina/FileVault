package utils

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
)

// GenerateSecureHash generates a cryptographically secure random hash
// Returns a 32-character hex string (16 bytes = 128 bits of entropy)
func GenerateSecureHash() (string, error) {
	// Generate 16 random bytes
	bytes := make([]byte, 16)
	_, err := rand.Read(bytes)
	if err != nil {
		return "", fmt.Errorf("failed to generate random bytes: %w", err)
	}
	
	// Convert to hex string
	return hex.EncodeToString(bytes), nil
}

// GenerateFileHash generates a hash for file public access
func GenerateFileHash() (string, error) {
	return GenerateSecureHash()
}

// GenerateFolderHash generates a hash for folder public access
func GenerateFolderHash() (string, error) {
	return GenerateSecureHash()
}

// ValidateHash checks if a hash is valid (32 hex characters)
func ValidateHash(hash string) bool {
	if len(hash) != 32 {
		return false
	}
	
	// Check if all characters are valid hex
	for _, c := range hash {
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	
	return true
}
