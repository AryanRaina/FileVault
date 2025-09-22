"use client";

import { useEffect, useState } from "react";
import {
  listOwnFiles,
  downloadUrl,
  FileMeta,
  deleteFile,
  searchFiles,
  shareFile,
  unshareFile,
  shareFolder,
  listSharedFiles,
  listSharedFolders,
  listFilesInSharedFolder,
  getStorageStats,
  StorageStats,
  Folder,
  SharedFolder,
  listFolders,
  createFolder,
  deleteFolder,
  getPublicFileLink,
  getPublicFolderLink,
} from "../../utils/api";
import { useAuth } from "../../contexts/AuthContext";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import Link from "next/link";
import { Share2, Lock, Globe, FolderPlus, BarChart3, Filter } from "lucide-react";

export default function FilesPage() {
  return (
    <ProtectedRoute>
      <FilesPageContent />
    </ProtectedRoute>
  );
}

function FilesPageContent() {
  const { token } = useAuth();
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [sharedFiles, setSharedFiles] = useState<FileMeta[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [sharedFolders, setSharedFolders] = useState<SharedFolder[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [searchFilename, setSearchFilename] = useState("");
  const [searchOwner, setSearchOwner] = useState("");
  const [searchDate, setSearchDate] = useState("");
  const [searchMime, setSearchMime] = useState("");
  const [searchSizeMin, setSearchSizeMin] = useState("");
  const [searchSizeMax, setSearchSizeMax] = useState("");
  const [searchTags, setSearchTags] = useState("");
  const [searchResults, setSearchResults] = useState<FileMeta[]>([]);
  const [message, setMessage] = useState<string>("");
  const [sortBy, setSortBy] = useState<string>("");
  const [showShared, setShowShared] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<number | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [shareEmail, setShareEmail] = useState("");
  const [sharingFileId, setSharingFileId] = useState<string | null>(null);
  const [sharingFolderId, setSharingFolderId] = useState<number | null>(null);
  const [publicLink, setPublicLink] = useState<string>("");
  const [showPublicLink, setShowPublicLink] = useState(false);
  const [publicLinkType, setPublicLinkType] = useState<"file" | "folder">("file");
  const [publicLinkName, setPublicLinkName] = useState<string>("");

  useEffect(() => {
    if (token) {
      loadData(token);
    }
  }, [token]);

  const loadData = async (token: string) => {
    try {
      const [filesData, sharedData, foldersData, sharedFoldersData, stats] = await Promise.all([
        listOwnFiles(token),
        listSharedFiles(token),
        listFolders(undefined, token),
        listSharedFolders(token),
        getStorageStats(token)
      ]);
      setFiles(filesData || []);
      setSharedFiles(sharedData || []);
      setFolders(foldersData || []);
      setSharedFolders(sharedFoldersData || []);
      setStorageStats(stats);
    } catch (error) {
      console.error("Failed to load data:", error);
    }
  };

  const handleSearch = async () => {
    if (!token) {
      setMessage("Please login first.");
      return;
    }
    const params: Record<string, string> = {};
    if (searchFilename) params.filename = searchFilename;
    if (searchOwner) params.owner = searchOwner;
    if (searchDate) params.date = searchDate;
    if (searchMime) params.mime = searchMime;
    if (searchSizeMin) params.size_min = searchSizeMin;
    if (searchSizeMax) params.size_max = searchSizeMax;
    if (searchTags) params.tags = searchTags;
    if (selectedFolder) params.folder_id = selectedFolder.toString();
    if (showShared) params.include_shared = "true";

    const results = await searchFiles(token, params);
    setSearchResults(results || []);

    const folderContext = selectedFolder
      ? ` in ${folders.find(f => f.id === selectedFolder)?.name || 'selected folder'}`
      : '';

    setMessage(results && results.length
      ? `🔎 Found ${results.length} file${results.length !== 1 ? 's' : ''}${folderContext}.`
      : `No files found${folderContext}.`
    );
  };

  const handleShareFile = async (fileId: string, isPublic?: boolean) => {
    if (!token) return;

    try {
      if (isPublic) {
        await shareFile(fileId, undefined, true, token);
        setMessage("✅ File made public!");
      } else if (shareEmail) {
        await shareFile(fileId, shareEmail, false, token);
        setMessage(`✅ File shared with ${shareEmail}!`);
      } else {
        await unshareFile(fileId.toString(), token);
        setMessage("✅ File unshared!");
      }
      setShareEmail("");
      setSharingFileId(null);
      loadData(token);
    } catch (error) {
      setMessage("❌ Failed to share file.");
    }
  };

  const handleToggleFilePublic = async (fileId: string, currentlyPublic: boolean) => {
    if (!token) return;

    try {
      // Find the file and check if it's in a private folder
      const file = files.find(f => f.id === fileId);
      const fileFolder = file?.folder_id ? folders.find(f => f.id === file.folder_id) : null;

      if (currentlyPublic) {
        // Make file private
        await unshareFile(fileId, token);
        setMessage("✅ File made private!");
      } else {
        // Check if the file is in a private folder
        if (fileFolder && !fileFolder.public_hash) {
          setMessage("❌ Cannot make file public - it's in a private folder. Make the folder public first.");
          return;
        }

        // Make file public
        await shareFile(fileId, undefined, true, token);
        setMessage("✅ File made public!");
      }

      loadData(token);
      setSearchResults([]);
    } catch (error) {
      console.error("File visibility error:", error);
      setMessage("❌ Failed to toggle file visibility.");
    }
  };

  const handleUnshareFile = async (fileId: string) => {
    if (!token) return;

    try {
      await unshareFile(fileId, token);
      setMessage("✅ File unshared!");
      setShareEmail("");
      setSharingFileId(null);
      loadData(token);
    } catch (error) {
      setMessage("❌ Failed to unshare file.");
    }
  };

  const handleShareFolder = async (folderId: number) => {
    if (!token) return;

    try {
      await shareFolder(folderId, shareEmail || undefined, false, token); // false = not public, sharing with user
      setMessage(shareEmail ? `✅ Folder shared with ${shareEmail}!` : "✅ Folder sharing updated!");
      setShareEmail("");
      setSharingFolderId(null);
      loadData(token);
    } catch (error) {
      console.error("Folder sharing error:", error);

      // Extract user-friendly error messages
      let errorMessage = 'Unknown error';
      if (error instanceof Error) {
        if (error.message.includes('user not found')) {
          errorMessage = `User with email "${shareEmail}" not found. Please check the email address.`;
        } else if (error.message.includes('400')) {
          errorMessage = 'Invalid request. Please check your input.';
        } else if (error.message.includes('403')) {
          errorMessage = 'You do not have permission to share this folder.';
        } else if (error.message.includes('500')) {
          errorMessage = 'Server error. Please try again later.';
        } else {
          errorMessage = error.message.replace(/^Failed to share folder: \d+ \w+ - /, '');
        }
      }

      setMessage(`❌ ${errorMessage}`);
    }
  };

  const handleToggleFolderPublic = async (folderId: number, currentlyPublic: boolean) => {
    if (!token) return;

    try {
      if (currentlyPublic) {
        // Make folder private
        await shareFolder(folderId, undefined, false, token);

        // When folder becomes private, make ALL files in the folder private
        const filesInFolder = files.filter(file => file.folder_id === folderId);
        if (filesInFolder.length > 0) {
          // Make all files in this folder private
          for (const file of filesInFolder) {
            if (file.is_public) {
              try {
                await unshareFile(file.id, token);
              } catch (error) {
                console.error(`Failed to make file ${file.filename} private:`, error);
              }
            }
          }
          setMessage(`✅ Folder made private! ${filesInFolder.length} file${filesInFolder.length !== 1 ? 's' : ''} also made private.`);
        } else {
          setMessage("✅ Folder made private!");
        }
      } else {
        // Make folder public - files keep their individual visibility settings
        await shareFolder(folderId, undefined, true, token);
        setMessage("✅ Folder made public! Files retain their individual visibility settings.");
      }

      // Reload data to reflect the changes
      loadData(token);
    } catch (error) {
      console.error("Folder visibility error:", error);
      setMessage("❌ Failed to toggle folder visibility.");
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName || !token) return;

    try {
      await createFolder(newFolderName, selectedFolder || undefined, token);
      setMessage("✅ Folder created successfully!");
      setNewFolderName("");
      loadData(token);
    } catch (error) {
      setMessage("❌ Failed to create folder.");
    }
  };

  const handleDeleteFolder = async (folderId: number) => {
    if (!token) return;

    try {
      await deleteFolder(folderId, token);
      setMessage("✅ Folder deleted successfully!");
      loadData(token);
    } catch (error) {
      setMessage("❌ Failed to delete folder.");
    }
  };

  const handleGetPublicFileLink = async (fileId: string) => {
    if (!token) return;
    
    try {
      const result = await getPublicFileLink(fileId, token);
      console.log('File link API response:', result);
      // Extract the hash from the API response and create frontend URL
      const publicLinkPath = result.public_link; // e.g., "/public/files/abcd1234..."
      const hashPart = publicLinkPath.split('/').pop(); // Extract the hash
      const fullUrl = `${window.location.origin}/public/file/${hashPart}`;
      setPublicLink(fullUrl);
      setPublicLinkType("file");
      setPublicLinkName(result.filename);
      setShowPublicLink(true);
      setMessage("✅ Public file link generated!");
    } catch (error) {
      console.error('File link generation error:', error);
      setMessage("❌ Failed to generate public file link.");
    }
  };

  const handleGetPublicFolderLink = async (folderId: number) => {
    if (!token) return;
    
    try {
      const result = await getPublicFolderLink(folderId, token);
      console.log('Folder link API response:', result);
      // Extract the hash from the API response and create frontend URL
      const publicLinkPath = result.public_link; // e.g., "/public/folders/abcd1234..."
      const hashPart = publicLinkPath.split('/').pop(); // Extract the hash
      const fullUrl = `${window.location.origin}/public/folder/${hashPart}`;
      setPublicLink(fullUrl);
      setPublicLinkType("folder");
      setPublicLinkName(result.folder_name);
      setShowPublicLink(true);
      setMessage("✅ Public folder link generated!");
    } catch (error) {
      console.error('Folder link generation error:', error);
      setMessage("❌ Failed to generate public folder link.");
    }
  };

  const applySorting = (data: FileMeta[]) => {
    if (!data || !Array.isArray(data) || data.length === 0) return data || [];
    const sorted = [...data];
    switch (sortBy) {
      case "filename":
        sorted.sort((a, b) => a.filename.localeCompare(b.filename));
        break;
      case "size":
        sorted.sort((a, b) => a.original_size - b.original_size);
        break;
      case "downloads":
        sorted.sort((a, b) => a.downloads - b.downloads);
        break;
      case "owner":
        sorted.sort((a, b) => a.owner_email.localeCompare(b.owner_email));
        break;
    }
    return sorted;
  };

  // Choose whether to show all files, search results, or shared files
  let displayFiles = searchResults.length > 0
    ? applySorting(searchResults)
    : showShared
      ? applySorting(sharedFiles)
      : applySorting(files);

  // Filter by selected folder if one is active
  if (selectedFolder && displayFiles) {
    displayFiles = displayFiles.filter(file => file.folder_id === selectedFolder);
  }

  // Ensure displayFiles is always an array and deduplicate by ID
  const safeDisplayFiles = Array.isArray(displayFiles)
    ? displayFiles.filter((file, index, self) =>
      index === self.findIndex(f => f.id === file.id)
    )
    : [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-6xl bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-4 sm:p-6 lg:p-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-6 text-center">
          File Management
        </h1>

        {/* Storage Statistics */}
        {storageStats && (
          <div className="bg-white/5 rounded-xl p-4 mb-6">
            <h3 className="text-base sm:text-lg font-semibold text-white flex items-center gap-2 mb-4">
              <BarChart3 size={20} /> Storage Statistics
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 text-xs sm:text-sm">
              <div className="text-center">
                <div className="text-gray-300">Files</div>
                <div className="text-white font-bold">{storageStats.file_count}</div>
              </div>
              <div className="text-center">
                <div className="text-gray-300">Storage Used</div>
                <div className="text-white font-bold">{(storageStats.total_storage_used / 1024 / 1024).toFixed(1)} MB</div>
              </div>
              <div className="text-center">
                <div className="text-gray-300">Savings</div>
                <div className="text-green-400 font-bold">{storageStats.storage_savings_percent.toFixed(1)}%</div>
              </div>
              <div className="text-center">
                <div className="text-gray-300">Dedup Ratio</div>
                <div className="text-blue-400 font-bold">{storageStats.deduplication_ratio.toFixed(1)}x</div>
              </div>
            </div>
          </div>
        )}

        {/* Folder Management */}
        <div className="space-y-6 mb-8">
          <div className="flex items-center justify-between">
            <h3 className="text-lg sm:text-xl font-semibold text-white flex items-center gap-3">
              <div className="p-2 bg-blue-500/20 rounded-lg">
                <FolderPlus size={20} className="text-blue-400" />
              </div>
              Folders
            </h3>
            {selectedFolder && (
              <button
                onClick={() => setSelectedFolder(null)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-500/20 text-gray-300 hover:bg-gray-500/30 hover:text-white transition-all duration-200"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                Clear Filter
              </button>
            )}
          </div>

          {/* Create New Folder */}
          <div className="bg-white/5 rounded-xl p-4 border border-white/10">
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                placeholder="Enter folder name..."
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                className="flex-1 px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder-gray-300 focus:border-blue-400 focus:bg-white/15 transition-all duration-200 text-sm sm:text-base"
              />
              <button
                onClick={handleCreateFolder}
                disabled={!newFolderName.trim()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-gradient-to-r from-blue-500 to-blue-600 text-white font-medium hover:from-blue-600 hover:to-blue-700 hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                </svg>
                Create Folder
              </button>
            </div>
          </div>

          {/* Active Folder Breadcrumb */}
          {selectedFolder && (
            <div className="bg-blue-500/10 border border-blue-400/30 rounded-xl p-4">
              <div className="flex items-center gap-2 text-blue-300">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-5l-2-2H5a2 2 0 00-2 2z" />
                </svg>
                <span className="text-sm">Viewing folder:</span>
                <span className="font-medium">
                  {folders.find(f => f.id === selectedFolder)?.name || 'Unknown Folder'}
                </span>
              </div>
            </div>
          )}

          {/* Visibility Rules Info */}
          <div className="bg-amber-500/10 border border-amber-400/30 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <div className="p-1 bg-amber-400/20 rounded-lg mt-0.5">
                <svg className="w-4 h-4 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="text-sm text-amber-200">
                <p className="font-medium mb-2">Folder Visibility Rules:</p>
                <ul className="space-y-1 text-xs text-amber-300">
                  <li>• <strong>Private folders</strong>: All files inside are automatically private</li>
                  <li>• <strong>Public folders</strong>: Files can have individual visibility settings</li>
                  <li>• Making a folder private will make all its files private</li>
                  <li>• Files in private folders cannot be made public directly</li>
                  <li>• Public folders generate secure hash-based URLs for easy sharing</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Folders Grid */}
          {folders && folders.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {folders.map(folder => (
                <div
                  key={folder.id}
                  className={`group relative bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-sm rounded-xl p-4 border transition-all duration-300 cursor-pointer ${selectedFolder === folder.id
                      ? 'border-blue-400 bg-blue-500/20 shadow-lg shadow-blue-500/25'
                      : 'border-white/10 hover:border-white/30 hover:bg-white/15 hover:shadow-lg'
                    }`}
                  onClick={() => setSelectedFolder(selectedFolder === folder.id ? null : folder.id)}
                >
                  {/* Folder Icon and Main Content */}
                  <div className="flex items-start gap-3 mb-3">
                    <div className={`p-2 rounded-lg transition-colors ${selectedFolder === folder.id
                        ? 'bg-blue-400/20 text-blue-300'
                        : 'bg-white/10 text-gray-300 group-hover:bg-white/20'
                      }`}>
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-5l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-white font-medium text-sm sm:text-base truncate group-hover:text-blue-200 transition-colors">
                        {folder.name}
                      </h4>
                      <div className="flex items-center gap-2 mt-1">
                        {folder.public_hash ? (
                          <div className="flex items-center gap-1 text-xs text-green-400">
                            <Globe size={12} />
                            <span>Public</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-xs text-gray-400">
                            <Lock size={12} />
                            <span>Private</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSharingFolderId(folder.id);
                        }}
                        className="p-1.5 rounded-lg bg-white/10 text-gray-300 hover:bg-blue-500/20 hover:text-blue-300 transition-all duration-200"
                        title="Share folder"
                      >
                        <Share2 size={14} />
                      </button>
                       {folder.public_hash && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleGetPublicFolderLink(folder.id);
                          }}
                          className="p-1.5 rounded-lg bg-white/10 text-gray-300 hover:bg-green-500/20 hover:text-green-300 transition-all duration-200"
                          title="Get public link"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                          </svg>
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleFolderPublic(folder.id, !!(folder.public_hash));
                        }}
                        className={`p-1.5 rounded-lg transition-all duration-200 ${folder.public_hash
                            ? 'bg-orange-500/20 text-orange-300 hover:bg-orange-500/30'
                            : 'bg-white/10 text-gray-300 hover:bg-purple-500/20 hover:text-purple-300'
                          }`}
                        title={folder.public_hash ? "Make folder private" : "Make folder public"}
                      >
                        <Globe size={14} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteFolder(folder.id);
                        }}
                        className="p-1.5 rounded-lg bg-white/10 text-gray-300 hover:bg-red-500/20 hover:text-red-300 transition-all duration-200"
                        title="Delete folder"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                    <div className="text-xs text-gray-400">
                      Click to filter
                    </div>
                  </div>

                  {/* Selected Indicator */}
                  {selectedFolder === folder.id && (
                    <div className="absolute -top-1 -right-1 w-3 h-3 bg-blue-400 rounded-full border-2 border-gray-900"></div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Shared Folders */}
        {sharedFolders && sharedFolders.length > 0 && (
          <div className="space-y-4 mb-6">
            <h3 className="text-base sm:text-lg font-semibold text-white flex items-center gap-2">
              <Share2 size={20} /> Folders Shared With You
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {sharedFolders.map(folder => (
                <div key={folder.id} className="bg-white/10 rounded-lg p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-white font-medium text-sm sm:text-base truncate">
                      {folder.name}
                    </h4>
                    <span className="text-xs text-gray-400">#{folders.indexOf(folder) + 1}</span>
                  </div>
                  <div className="text-xs text-gray-300">
                    <div>Owner: {folder.owner_email}</div>
                    <div>Shared: {new Date(folder.shared_at).toLocaleDateString()}</div>
                  </div>
                  <button
                    onClick={async () => {
                      if (!token) return;
                      try {
                        const files = await listFilesInSharedFolder(folder.id, token);
                        if (files.length > 0) {
                          setSharedFiles(files);
                          setShowShared(true);
                          setSearchResults([]); // Clear search results to show shared files
                          setMessage(`📁 Showing ${files.length} files from folder "${folder.name}"`);
                        } else {
                          setMessage(`📁 Folder "${folder.name}" is empty`);
                        }
                      } catch (error) {
                        setMessage(`❌ Failed to load folder contents: ${error instanceof Error ? error.message : 'Unknown error'}`);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-500 text-white font-medium hover:bg-blue-600 hover:shadow-md transition-all duration-200"
                  >
                    View Contents
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Advanced Search UI */}
        <div className="space-y-4 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-lg sm:text-xl font-semibold text-white flex items-center gap-2">
              <Filter size={20} /> Advanced Search
              {selectedFolder && (
                <span className="text-sm text-blue-300 bg-blue-500/20 px-2 py-1 rounded">
                  in {folders.find(f => f.id === selectedFolder)?.name}
                </span>
              )}
            </h2>
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-4">
              <button
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10 transition-all duration-200"
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4" />
                </svg>
                {showAdvanced ? "Hide" : "Show"} Advanced
              </button>
              <button
                onClick={async () => {
                  if (showShared) {
                    // If currently showing shared files, hide them
                    setShowShared(false);
                    setSearchResults([]);
                    setMessage("");
                  } else {
                    // If not showing shared files, load all shared files
                    if (token) {
                      try {
                        const allSharedFiles = await listSharedFiles(token);
                        setSharedFiles(allSharedFiles || []);
                        setShowShared(true);
                        setSearchResults([]);
                        setMessage("📁 Showing all shared files");
                      } catch (error) {
                        setMessage("❌ Failed to load shared files");
                      }
                    }
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all duration-200 ${showShared
                    ? "bg-green-500 text-white hover:bg-green-600 hover:shadow-md"
                    : "text-green-400 hover:text-green-300 hover:bg-green-500/10"
                  }`}
              >
                {showShared ? "Hide" : "Show"} Shared Files
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <input
              placeholder="Filename"
              value={searchFilename}
              onChange={e => setSearchFilename(e.target.value)}
              className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
            />
            <input
              placeholder="Owner Email"
              value={searchOwner}
              onChange={e => setSearchOwner(e.target.value)}
              className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
            />
            <input
              type="date"
              value={searchDate}
              onChange={e => setSearchDate(e.target.value)}
              className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
              aria-label="Search by upload date"
            />
          </div>

          {showAdvanced && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <input
                placeholder="MIME type"
                value={searchMime}
                onChange={e => setSearchMime(e.target.value)}
                className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
              />
              <input
                placeholder="Min size (bytes)"
                value={searchSizeMin}
                onChange={e => setSearchSizeMin(e.target.value)}
                className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
              />
              <input
                placeholder="Max size (bytes)"
                value={searchSizeMax}
                onChange={e => setSearchSizeMax(e.target.value)}
                className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
              />
              <input
                placeholder="Tags (comma-separated)"
                value={searchTags}
                onChange={e => setSearchTags(e.target.value)}
                className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
              />
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <button
              onClick={handleSearch}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-indigo-500 text-white font-medium hover:bg-indigo-600 hover:shadow-md transition-all duration-200"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              Search
            </button>

            {/* Sorting Dropdown */}
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value)}
              className="px-4 py-2 rounded-lg bg-white text-gray-900 focus:bg-gray-100 focus:text-black transition-colors text-sm sm:text-base"
              aria-label="Sort files by"
            >
              <option value="">Sort By</option>
              <option value="filename">Filename</option>
              <option value="size">Size</option>
              <option value="downloads">Downloads</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          {message && (
            <p className="text-gray-300 text-center mt-2 text-sm sm:text-base">{message}</p>
          )}
        </div>

        {(safeDisplayFiles.length === 0) ? (
          <div className="text-center py-12">
            <div className="mb-4">
              <svg className="w-16 h-16 text-gray-500 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-5l-2-2H5a2 2 0 00-2 2z" />
              </svg>
            </div>
            <p className="text-gray-300 text-lg mb-2">
              {selectedFolder
                ? `No files in ${folders.find(f => f.id === selectedFolder)?.name || 'this folder'}`
                : searchResults.length > 0
                  ? 'No files match your search criteria'
                  : showShared
                    ? 'No shared files available'
                    : 'No files uploaded yet'
              }
            </p>
            <p className="text-gray-500 text-sm">
              {selectedFolder
                ? 'Click "Clear Filter" above to see all files, or upload files to this folder'
                : 'Upload some files to get started'
              }
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Files Header with Count */}
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Files
                {selectedFolder && (
                  <span className="text-blue-300">
                    in {folders.find(f => f.id === selectedFolder)?.name}
                  </span>
                )}
              </h3>
              <div className="text-sm text-gray-400">
                {safeDisplayFiles.length} file{safeDisplayFiles.length !== 1 ? 's' : ''}
              </div>
            </div>

            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto mt-6">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-white/20 text-gray-200">
                    <th className="py-3 px-4">S.No</th>
                    <th className="py-3 px-4">Filename</th>
                    <th className="py-3 px-4">Owner</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">MIME</th>
                    <th className="py-3 px-4">Downloads</th>
                    <th className="py-3 px-4">Upload Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Tags</th>
                    <th className="py-3 px-4">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {safeDisplayFiles.map((f, i) => (
                    <tr
                      key={f.id}
                      className={`${i % 2 === 0 ? "bg-white/5" : "bg-white/10"
                        } hover:bg-indigo-500/30 transition`}
                    >
                      <td className="py-3 px-4 text-gray-200">{i + 1}</td>
                      <td className="py-3 px-4 text-gray-100">
                        <div className="min-w-0">
                          <div className="font-medium max-w-[16rem] truncate" title={f.filename}>{f.filename}</div>
                          {f.folder_name && (
                            <div className="text-xs text-gray-400">📁 {f.folder_name}</div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-gray-300">
                        <div className="max-w-[14rem] truncate" title={f.owner_email}>{f.owner_email}</div>
                      </td>
                      <td className="py-3 px-4 text-gray-300">
                        <div>
                          <div>{(f.original_size / 1024).toFixed(1)} KB</div>
                          {f.reference_count > 1 && (
                            <div className="text-xs text-blue-400">
                              {f.reference_count} refs
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-gray-300 text-xs">
                        <div className="max-w-[12rem] truncate" title={f.mime}>{f.mime}</div>
                      </td>
                      <td className="py-3 px-4 text-gray-300">{f.downloads}</td>
                      <td className="py-3 px-4 text-gray-300 text-sm">
                        {new Date(f.upload_date).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-gray-300">
                        <div className="flex items-center gap-2">
                          {f.is_public ? (
                            <Globe size={16} className="text-green-400" aria-label="Public" />
                          ) : (
                            <Lock size={16} className="text-gray-400" aria-label="Private" />
                          )}
                          {f.folder_id && folders.find(folder => folder.id === f.folder_id && !folder.public_hash) && (
                            <div className="text-xs text-orange-400 flex items-center gap-1" title="Visibility constrained by private folder">
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                              Folder-restricted
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-gray-300">
                        {f.tags && f.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {f.tags.slice(0, 2).map((tag, idx) => (
                              <span key={idx} className="text-xs bg-blue-500/20 text-blue-300 px-2 py-1 rounded">
                                {tag}
                              </span>
                            ))}
                            {f.tags.length > 2 && (
                              <span className="text-xs text-gray-400">+{f.tags.length - 2}</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex gap-2">
                          <a
                            href={downloadUrl(f.id)}
                            target="_blank"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-500 text-white text-sm font-medium hover:bg-indigo-600 hover:shadow-md transition-all duration-200"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                            Download
                          </a>
                          {!showShared && (
                            <>
                              <button
                                onClick={() => handleToggleFilePublic(f.id, f.is_public)}
                                disabled={!f.is_public && f.folder_id ? !!folders.find(folder => folder.id === f.folder_id && !folder.public_hash) : false}
                                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-medium hover:shadow-md transition-all duration-200 ${(!f.is_public && f.folder_id && folders.find(folder => folder.id === f.folder_id && !folder.public_hash))
                                    ? 'bg-gray-400 cursor-not-allowed opacity-50'
                                    : f.is_public
                                      ? 'bg-orange-500 hover:bg-orange-600'
                                      : 'bg-purple-500 hover:bg-purple-600'
                                  }`}
                                title={
                                  (!f.is_public && f.folder_id && folders.find(folder => folder.id === f.folder_id && !folder.public_hash))
                                    ? 'Cannot make public - file is in a private folder'
                                    : f.is_public ? 'Make file private' : 'Make file public'
                                }
                              >
                                <Globe size={16} />
                                {f.is_public ? 'Make Private' : 'Make Public'}
                              </button>
                              <button
                                onClick={() => setSharingFileId(f.id)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-green-500 text-white text-sm font-medium hover:bg-green-600 hover:shadow-md transition-all duration-200"
                              >
                                <Share2 size={16} />
                                Share
                              </button>
                              <button
                                onClick={async () => {
                                  if (!token) return;
                                  await deleteFile(f.id, token);
                                  loadData(token);
                                  setSearchResults([]);
                                }}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-500 text-white text-sm font-medium hover:bg-red-600 hover:shadow-md transition-all duration-200"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="lg:hidden mt-6 space-y-4">
              {safeDisplayFiles.map((f, i) => (
                <div
                  key={f.id}
                  className="bg-white/10 rounded-lg p-4 space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-white font-medium text-sm sm:text-base truncate">
                        {f.filename}
                      </h3>
                      {f.folder_name && (
                        <p className="text-xs text-gray-400">📁 {f.folder_name}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 ml-2">
                      {f.is_public ? (
                        <Globe size={16} className="text-green-400" aria-label="Public" />
                      ) : (
                        <Lock size={16} className="text-gray-400" aria-label="Private" />
                      )}
                      {f.folder_id && folders.find(folder => folder.id === f.folder_id && !folder.public_hash) && (
                        <div className="text-xs text-orange-400" title="Visibility constrained by private folder">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </div>
                      )}
                      <span className="text-xs text-gray-400">#{i + 1}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs sm:text-sm">
                    <div>
                      <span className="text-gray-400">Owner:</span>
                      <div className="text-white truncate">{f.owner_email}</div>
                    </div>
                    <div>
                      <span className="text-gray-400">Size:</span>
                      <div className="text-white">{(f.original_size / 1024).toFixed(1)} KB</div>
                    </div>
                    <div>
                      <span className="text-gray-400">Downloads:</span>
                      <div className="text-white">{f.downloads}</div>
                    </div>
                    <div>
                      <span className="text-gray-400">Date:</span>
                      <div className="text-white text-xs">{new Date(f.upload_date).toLocaleDateString()}</div>
                    </div>
                  </div>

                  {f.tags && f.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {f.tags.slice(0, 3).map((tag, idx) => (
                        <span key={idx} className="text-xs bg-blue-500/20 text-blue-300 px-2 py-1 rounded">
                          {tag}
                        </span>
                      ))}
                      {f.tags.length > 3 && (
                        <span className="text-xs text-gray-400">+{f.tags.length - 3}</span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    <a
                      href={downloadUrl(f.id)}
                      target="_blank"
                      className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-500 text-white text-sm font-medium hover:bg-indigo-600 hover:shadow-md transition-all duration-200"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      Download
                    </a>
                    {!showShared && (
                      <>
                        <button
                          onClick={() => handleToggleFilePublic(f.id, f.is_public)}
                          disabled={!f.is_public && f.folder_id ? !!folders.find(folder => folder.id === f.folder_id && !folder.public_hash) : false}
                          className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-white text-sm font-medium hover:shadow-md transition-all duration-200 ${(!f.is_public && f.folder_id && folders.find(folder => folder.id === f.folder_id && !folder.public_hash))
                              ? 'bg-gray-400 cursor-not-allowed opacity-50'
                              : f.is_public
                                ? 'bg-orange-500 hover:bg-orange-600'
                                : 'bg-purple-500 hover:bg-purple-600'
                            }`}
                          title={
                            (!f.is_public && f.folder_id && folders.find(folder => folder.id === f.folder_id && !folder.public_hash))
                              ? 'Cannot make public - file is in a private folder'
                              : f.is_public ? 'Make file private' : 'Make file public'
                          }
                        >
                          <Globe size={16} />
                          {f.is_public ? 'Make Private' : 'Make Public'}
                        </button>
                        <button
                          onClick={() => setSharingFileId(f.id)}
                          className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-green-500 text-white text-sm font-medium hover:bg-green-600 hover:shadow-md transition-all duration-200"
                        >
                          <Share2 size={16} />
                          Share
                        </button>
                        <button
                          onClick={async () => {
                            if (token) {
                              await deleteFile(f.id, token);
                              loadData(token);
                              setSearchResults([]);
                            }
                          }}
                          className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-red-500 text-white text-sm font-medium hover:bg-red-600 hover:shadow-md transition-all duration-200"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* File Sharing Modal */}
        {sharingFileId && (
          <div
            className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 p-4 pt-20"
            onClick={() => setSharingFileId(null)}
          >
            <div
              className="bg-gray-800 rounded-xl p-4 sm:p-6 w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base sm:text-lg font-semibold text-white mb-4">Share File</h3>
              <div className="space-y-4">
                <input
                  placeholder="Email address (optional)"
                  value={shareEmail}
                  onChange={(e) => setShareEmail(e.target.value)}
                  className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
                />
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={() => handleGetPublicFileLink(sharingFileId)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-purple-500 text-white font-medium hover:bg-purple-600 hover:shadow-md transition-all duration-200"
                  >
                    <Globe size={18} />
                    Get Public Link
                  </button>
                  <button
                    onClick={() => handleShareFile(sharingFileId, false)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-blue-500 text-white font-medium hover:bg-blue-600 hover:shadow-md transition-all duration-200"
                  >
                    <Share2 size={18} />
                    Share Privately
                  </button>
                  <button
                    onClick={() => handleUnshareFile(sharingFileId)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-red-500 text-white font-medium hover:bg-red-600 hover:shadow-md transition-all duration-200"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728L5.636 5.636m12.728 12.728L18.364 5.636M5.636 18.364l12.728-12.728" />
                    </svg>
                    Unshare
                  </button>
                </div>
                <button
                  onClick={() => setSharingFileId(null)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-gray-500 text-white font-medium hover:bg-gray-600 hover:shadow-md transition-all duration-200"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Folder Sharing Modal */}
        {sharingFolderId && (
          <div
            className="fixed inset-0 bg-black/50 flex justify-center items-start z-50 p-4 pt-20"
            onClick={() => setSharingFolderId(null)}
          >
            <div
              className="bg-gray-800 rounded-xl p-4 sm:p-6 w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base sm:text-lg font-semibold text-white mb-4">Share Folder</h3>
              <div className="space-y-4">
                <input
                  placeholder="Email address (optional)"
                  value={shareEmail}
                  onChange={(e) => setShareEmail(e.target.value)}
                  className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-300 text-sm sm:text-base"
                />
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={() => handleGetPublicFolderLink(sharingFolderId)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-purple-500 text-white font-medium hover:bg-purple-600 hover:shadow-md transition-all duration-200"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                    </svg>
                    Get Public Link
                  </button>
                  <button
                    onClick={() => handleShareFolder(sharingFolderId)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-blue-500 text-white font-medium hover:bg-blue-600 hover:shadow-md transition-all duration-200"
                  >
                    <Share2 size={18} />
                    Share Folder
                  </button>
                  <button
                    onClick={() => setSharingFolderId(null)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-gray-500 text-white font-medium hover:bg-gray-600 hover:shadow-md transition-all duration-200"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Public Link Modal */}
        {showPublicLink && (
          <div
            className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 p-4 pt-20"
            onClick={() => setShowPublicLink(false)}
          >
            <div
              className="bg-gray-800 rounded-xl p-4 sm:p-6 w-full max-w-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base sm:text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <Globe size={20} />
                Public {publicLinkType === "file" ? "File" : "Folder"} Link
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm text-gray-300 mb-2">
                    {publicLinkType === "file" ? "File" : "Folder"}: {publicLinkName}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={publicLink}
                      readOnly
                      className="flex-1 px-4 py-2 rounded bg-white/20 text-white text-sm sm:text-base border border-white/20"
                      aria-label="Public link URL"
                    />
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(publicLink);
                        setMessage("✅ Link copied to clipboard!");
                      }}
                      className="px-4 py-2 rounded bg-indigo-500 text-white hover:bg-indigo-600 transition text-sm sm:text-base"
                    >
                      Copy
                    </button>
                  </div>
                </div>
                <div className="text-xs text-gray-400">
                  This secure hash-based link allows anyone to {publicLinkType === "file" ? "download" : "view"} this {publicLinkType} without authentication. The link uses a unique hash for security.
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <a
                    href={publicLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-green-500 text-white font-medium hover:bg-green-600 hover:shadow-md transition-all duration-200"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                    Open Link
                  </a>
                  <button
                    onClick={() => setShowPublicLink(false)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-gray-500 text-white font-medium hover:bg-gray-600 hover:shadow-md transition-all duration-200"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 text-center flex flex-col sm:flex-row justify-center gap-4">
          <Link
            href="/"
            className="text-indigo-400 hover:text-indigo-300 transition text-sm sm:text-base"
          >
            ⬅️ Back to Upload
          </Link>
          <Link
            href="/admin"
            className="text-purple-400 hover:text-purple-300 transition text-sm sm:text-base"
          >
            🔧 Admin Panel
          </Link>
        </div>
      </div>
    </div>
  );
}
