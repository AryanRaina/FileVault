// Package handlers contains HTTP handlers for the File Vault API.
//
// Subpackages define request handlers for:
//   - user: signup/login/session validation and admin actions
//   - upload: content-addressed uploads with quota and MIME validation
//   - download: authenticated and public file downloads
//   - folder: CRUD for folders and public folder listing
//   - share: sharing files/folders (public or with users)
//   - stats: per-user and global statistics
package handlers
