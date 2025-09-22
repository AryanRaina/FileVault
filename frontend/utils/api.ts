/**
 * HTTP client for the File Vault API.
 *
 * All methods here return parsed JSON and, unless noted, throw an Error when
 * the response is not OK. The base URL defaults to http://localhost:9090,
 * and can be overridden via NEXT_PUBLIC_API_URL.
 */
const API_URL = (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL)
  ? process.env.NEXT_PUBLIC_API_URL
  : "http://localhost:9090";

export interface SignupResponse {
  ok?: boolean;
  error?: string;
}

export interface LoginResponse {
  token: string;
}

export interface LogoutResponse {
  message: string;
  ok: string;
}

export interface SessionValidationResponse {
  valid: boolean;
  user_id: number;
  email: string;
  is_admin: boolean;
  expires_at: string;
}

export interface UploadResponse {
  id: number;
  filename: string;
  sha256: string;
  original_size: number;
  dedup: boolean;
}

export interface FileMeta {
  id: string; // Now using hash instead of number
  filename: string;
  owner_email: string;
  original_size: number;
  uploaded_size: number;
  upload_date: string;
  downloads: number;
  mime: string;
  is_public: boolean;
  tags: string[];
  folder_id?: number;
  folder_name?: string;
  reference_count: number;
}

export interface Folder {
  id: number;
  name: string;
  owner_id: number;
  parent_id?: number;
  created_at: string;
  files?: number[];
  subfolders?: number[];
  public_hash?: string;
  is_public?: boolean;
}

export interface SharedFolder extends Folder {
  owner_email: string;
  shared_at: string;
}

export interface StorageStats {
  total_storage_used: number;
  original_storage_used: number;
  storage_savings: number;
  storage_savings_percent: number;
  file_count: number;
  unique_content_count: number;
  deduplication_ratio: number;
}

export interface UploadMetadata {
  folder_id?: number;
  tags?: string[];
  is_public?: boolean;
}

/** Sign up a new user. */
export async function signup(email: string, password: string): Promise<SignupResponse> {
  const res = await fetch(`${API_URL}/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return res.json();
}

/** Log in and receive a bearer token to use in Authorization headers. */
export async function login(email: string, password: string): Promise<LoginResponse> {
  const res = await fetch(`${API_URL}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return res.json();
}

/** Informational logout endpoint; JWTs are stateless and expire on their own. */
export async function logout(token: string): Promise<LogoutResponse> {
  const res = await fetch(`${API_URL}/logout`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      Authorization: `${token}`
    },
  });
  return res.json();
}

/** Validate a JWT and return user identity and admin status. */
export async function validateSession(token: string): Promise<SessionValidationResponse> {
  const res = await fetch(`${API_URL}/validate-session`, {
    method: "GET",
    headers: { Authorization: `${token}` },
  });
  
  if (!res.ok) {
    throw new Error(`Session validation failed: ${res.status} ${res.statusText}`);
  }
  
  return res.json();
}

/**
 * Upload a file with optional metadata. Throws with an Error('quota exceeded')
 * and embeds `quotaData` on the error when the server returns a quota error.
 */
export async function uploadFile(file: File, token: string, metadata?: UploadMetadata): Promise<UploadResponse[]> {
  const form = new FormData();
  form.append("file", file);
  
  if (metadata) {
    form.append("metadata", JSON.stringify(metadata));
  }

  const res = await fetch(`${API_URL}/upload`, {
    method: "POST",
    headers: { Authorization: `${token}` },
    body: form,
  });

  if (!res.ok) {
    // Try to parse as JSON first, fallback to text
    try {
      const errorData = await res.json();
      
      // For quota exceeded errors, pass the full error object
      if (errorData.error === 'quota exceeded') {
        console.log('API: Creating quota exceeded error with data:', errorData);
        const error = new Error('quota exceeded');
        (error as any).quotaData = errorData;
        console.log('API: Throwing error:', error);
        throw error;
      }
      
      // For other errors, use the error message
      const errorMessage = errorData.error || errorData.message || `Upload failed: ${res.status} ${res.statusText}`;
      throw new Error(errorMessage);
    } catch (jsonError) {
      console.log('API: JSON parsing failed, caught error:', jsonError);
      // If JSON parsing fails, get the text response
      if (jsonError instanceof Error && jsonError.message === 'quota exceeded') {
        console.log('API: Re-throwing quota error with data:', (jsonError as any).quotaData);
        throw jsonError; // Re-throw quota errors with quotaData
      }
      
      const errorText = await res.text();
      const errorMessage = errorText || `Upload failed: ${res.status} ${res.statusText}`;
      console.log('API: Throwing text error:', errorMessage);
      throw new Error(errorMessage);
    }
  }

  return res.json();
}

/** Admin list of files. Requires admin token. */
export async function listFiles(token: string): Promise<FileMeta[]> {
  const res = await fetch(`${API_URL}/admin/files`, {
    headers: { Authorization: `${token}` },
  });
  
  if (!res.ok) {
    const errorData = await res.json();
    throw new Error(errorData.error || `Failed to list files: ${res.status} ${res.statusText}`);
  }
  
  return res.json();
}

/** List files owned by the current user. */
export async function listOwnFiles(token: string): Promise<FileMeta[]> {
  const res = await fetch(`${API_URL}/files`, {
    headers: { Authorization: `${token}` },
  });
  return res.json();
}

/** Build a download URL for an authenticated download by file hash. */
export function downloadUrl(id: string): string {
  return `${API_URL}/files/download?id=${id}`;
}

/** Delete a file owned by the current user by its public hash. */
export async function deleteFile(id: string, token: string): Promise<{ ok: boolean }> {
  const res = await fetch(`${API_URL}/files/delete?id=${id}`, {
    method: "DELETE",
    headers: { Authorization: `${token}` },
  });
  return res.json();
}

// Admin delete any file by id (hash or numeric id)
/** Admin delete for any file by hash or numeric id. */
export async function adminDeleteFile(id: string, token: string): Promise<{ ok: boolean }> {
  const res = await fetch(`${API_URL}/admin/files/delete?id=${id}`, {
    method: "DELETE",
    headers: { Authorization: `${token}` },
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(msg || `Failed to delete file: ${res.status}`);
  }
  return res.json();
}

/** Search files with filters; set include_shared=true to include shared results. */
export async function searchFiles(token: string, params: Record<string, string>): Promise<FileMeta[]> {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`${API_URL}/files/search?${query}`, {
    headers: { Authorization: `${token}` },
  });
  return res.json();
}


// 🔹 List folders
/** List folders for the current user; optionally by parent folder id. */
export async function listFolders(parentId?: number, token?: string): Promise<Folder[]> {
  const params = parentId ? `?parent_id=${parentId}` : "";
  const res = await fetch(`${API_URL}/folders${params}`, {
    headers: { Authorization: `${token}` },
  });

  if (!res.ok) {
    throw new Error(`Failed to list folders: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

// 🔹 Create folder
/** Create a new folder under an optional parent. */
export async function createFolder(
  name: string,
  parentId?: number,
  token?: string
): Promise<Folder> {
  const res = await fetch(`${API_URL}/folders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `${token}`,
    },
    body: JSON.stringify({ name, parent_id: parentId ?? null }),
  });

  if (!res.ok) {
    throw new Error(`Failed to create folder: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

// 🔹 Delete folder
/** Delete an empty folder by id. */
export async function deleteFolder(folderId: number, token?: string): Promise<void> {
  const res = await fetch(`${API_URL}/folders/${folderId}`, {
    method: "DELETE",
    headers: { Authorization: `${token}` },
  });

  if (!res.ok) {
    throw new Error(`Failed to delete folder: ${res.status} ${res.statusText}`);
  }
}

// File sharing
/** Share a file publicly (isPublic=true) or with a user via email. */
export async function shareFile(fileId: string, sharedWithEmail?: string, isPublic?: boolean, token?: string): Promise<{ ok: boolean }> {
  const res = await fetch(`${API_URL}/files/share`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      Authorization: `${token}` 
    },
    body: JSON.stringify({ file_id: fileId, shared_with_email: sharedWithEmail, is_public: isPublic }),
  });
  return res.json();
}

/** Make a file private and remove any user shares. */
export async function unshareFile(fileId: string, token?: string): Promise<{ ok: boolean }> {
  const res = await fetch(`${API_URL}/files/unshare`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      Authorization: `${token}` 
    },
    body: JSON.stringify({ file_id: fileId }),
  });
  return res.json();
}

/** List files that are shared with the current user. */
export async function listSharedFiles(token?: string): Promise<FileMeta[]> {
  const res = await fetch(`${API_URL}/files/shared`, {
    headers: { Authorization: `${token}` },
  });
  return res.json();
}

/** List folders that are shared with the current user. */
export async function listSharedFolders(token?: string): Promise<any[]> {
  const res = await fetch(`${API_URL}/folders/shared`, {
    headers: { Authorization: `${token}` },
  });
  
  if (!res.ok) {
    throw new Error(`Failed to list shared folders: ${res.status} ${res.statusText}`);
  }
  
  return res.json();
}

/** List files within a folder shared with the current user. */
export async function listFilesInSharedFolder(folderId: number, token?: string): Promise<FileMeta[]> {
  const res = await fetch(`${API_URL}/files/search?folder_id=${folderId}&include_shared=true`, {
    headers: { Authorization: `${token}` },
  });
  
  if (!res.ok) {
    throw new Error(`Failed to list files in shared folder: ${res.status} ${res.statusText}`);
  }
  
  return res.json();
}

/** Share a folder publicly or with a user (or make it private). */
export async function shareFolder(folderId: number, sharedWithEmail?: string, isPublic?: boolean, token?: string): Promise<{ ok: boolean }> {
  const res = await fetch(`${API_URL}/folder/share`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      Authorization: `${token}` 
    },
    body: JSON.stringify({ 
      folder_id: folderId, 
      shared_with_email: sharedWithEmail, 
      is_public: isPublic || false 
    }),
  });
  
  if (!res.ok) {
    const errorText = await res.text();
    // Create a more specific error based on the response
    if (res.status === 400 && errorText.includes('user not found')) {
      throw new Error('user not found');
    } else if (res.status === 403) {
      throw new Error('permission denied');
    } else if (res.status === 500) {
      throw new Error('server error');
    } else {
      throw new Error(`${res.status} ${res.statusText} - ${errorText}`);
    }
  }
  
  return res.json();
}

// Storage statistics
/** Fetch storage statistics for the current user. */
export async function getStorageStats(token?: string): Promise<StorageStats> {
  const res = await fetch(`${API_URL}/stats/storage`, {
    headers: { Authorization: `${token}` },
  });
  
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to get storage stats: ${res.status} ${errorText}`);
  }
  
  const data = await res.json();
  // The backend returns a nested structure, combine storage_stats with other fields
  return {
    ...data.storage_stats,
    file_count: data.file_count,
    unique_content_count: data.unique_content_count,
    deduplication_ratio: data.deduplication_ratio
  };
}

/** Admin-only global statistics. */
export async function getGlobalStats(token?: string): Promise<any> {
  const res = await fetch(`${API_URL}/stats/global`, {
    headers: { Authorization: `${token}` },
  });
  
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to get global stats: ${res.status} ${errorText}`);
  }
  
  return res.json();
}

/** Detailed per-file statistics by numeric file id. */
export async function getFileStats(fileId: number, token?: string): Promise<any> {
  const res = await fetch(`${API_URL}/stats/file?file_id=${fileId}`, {
    headers: { Authorization: `${token}` },
  });
  
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to get file stats: ${res.status} ${errorText}`);
  }
  
  return res.json();
}

// Admin functions
/** Promote a user to admin (admin token required). */
export async function promoteToAdmin(email: string, token?: string): Promise<{ message: string }> {
  const res = await fetch(`${API_URL}/admin/promote`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      Authorization: `${token}` 
    },
    body: JSON.stringify({ email }),
  });
  
  if (!res.ok) {
    const errorData = await res.json();
    throw new Error(errorData.error || `Failed to promote user: ${res.status} ${res.statusText}`);
  }
  
  return res.json();
}

// Public sharing functions
/** Get or create a public link for a file by its hash. */
export async function getPublicFileLink(fileId: string, token?: string): Promise<{ ok: boolean; public_link: string; file_id: string; filename: string }> {
  const res = await fetch(`${API_URL}/files/public-link`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      Authorization: `${token}` 
    },
    body: JSON.stringify({ file_id: fileId }),
  });
  
  if (!res.ok) {
    const errorData = await res.json();
    throw new Error(errorData.error || `Failed to get public link: ${res.status} ${res.statusText}`);
  }
  
  return res.json();
}

/** Get or create a public listing link for a folder by id. */
export async function getPublicFolderLink(folderId: number, token?: string): Promise<{ ok: boolean; public_link: string; folder_id: number; folder_name: string }> {
  const res = await fetch(`${API_URL}/folders/public-link`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      Authorization: `${token}` 
    },
    body: JSON.stringify({ folder_id: folderId }),
  });
  
  if (!res.ok) {
    const errorData = await res.json();
    throw new Error(errorData.error || `Failed to get public link: ${res.status} ${res.statusText}`);
  }
  
  return res.json();
}

// Public access functions (no auth required)
/** URL for public file download by hash. */
export function getPublicFileUrl(fileHash: string): string {
  return `${API_URL}/public/files/${fileHash}`;
}

/** URL for public folder listing by numeric id (backward compat). */
export function getPublicFolderUrl(folderId: number): string {
  return `${API_URL}/public/folders/${folderId}`;
}

/** URL for public folder listing by hash. */
export function getPublicFolderUrlByHash(folderHash: string): string {
  return `${API_URL}/public/folders/${folderHash}`;
}

/** Fetch public folder listing JSON by folder hash. */
export async function getPublicFolderContents(folderHash: string): Promise<any> {
  console.log('Fetching from URL:', `${API_URL}/public/folders/${folderHash}`);
  
  const res = await fetch(`${API_URL}/public/folders/${folderHash}`, {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
    },
  });
  
  if (!res.ok) {
    console.error('Response not ok:', res.status, res.statusText);
    let errorMessage = `Failed to get folder contents: ${res.status} ${res.statusText}`;
    try {
      const errorData = await res.json();
      errorMessage = errorData.error || errorMessage;
    } catch (e) {
      console.error('Failed to parse error response:', e);
    }
    throw new Error(errorMessage);
  }
  
  return res.json();
}

/** Revoke admin rights from a user (admin token required). */
export async function revokeAdmin(email: string, token?: string): Promise<{ message: string }> {
  const res = await fetch(`${API_URL}/admin/revoke`, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      Authorization: `${token}` 
    },
    body: JSON.stringify({ email }),
  });
  
  if (!res.ok) {
    let msg = '';
    try {
      const errorData = await res.json();
      msg = errorData.error || '';
    } catch {}
    throw new Error(msg || `Failed to revoke admin: ${res.status} ${res.statusText}`);
  }
  
  return res.json();
}