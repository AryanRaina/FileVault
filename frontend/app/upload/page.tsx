"use client";

import { useState, useRef, useEffect } from "react";
import { uploadFile, UploadResponse, UploadMetadata, Folder, createFolder, listFolders, getStorageStats, StorageStats } from "../../utils/api";
import { useAuth } from "../../contexts/AuthContext";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { Upload, FolderPlus, BarChart3, Tag, Globe, ArrowLeft, X, Trash2, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import Link from "next/link";

export default function UploadPage() {
  return (
    <ProtectedRoute>
      <UploadPageContent />
    </ProtectedRoute>
  );
}

function UploadPageContent() {
  const { token } = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const [message, setMessage] = useState("");
  const [folders, setFolders] = useState<Folder[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<number | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [tags, setTags] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ [key: number]: number }>({});
  const [uploadStatus, setUploadStatus] = useState<{ [key: number]: 'pending' | 'uploading' | 'completed' | 'error' }>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load data when component mounts
  useEffect(() => {
    if (token) {
      loadFolders(token);
      loadStorageStats(token);
    }
  }, [token]);

  const loadFolders = async (token: string) => {
    try {
      const foldersData = await listFolders(undefined, token);
      setFolders(foldersData || []);
    } catch (error) {
      console.error("Failed to load folders:", error);
      setFolders([]);
    }
  };

  const loadStorageStats = async (token: string) => {
    try {
      const stats = await getStorageStats(token);
      setStorageStats(stats);
    } catch (error) {
      console.error("Failed to load storage stats:", error);
    }
  };

  const handleUpload = async () => {
    if (!files || !files.length || !token) {
      setMessage("Please select files to upload");
      return;
    }

    try {
      setIsUploading(true);
      setMessage("Starting upload...");
      
      // Initialize upload states
      const initialProgress: { [key: number]: number } = {};
      const initialStatus: { [key: number]: 'pending' | 'uploading' | 'completed' | 'error' } = {};
      
      files.forEach((_, index) => {
        initialProgress[index] = 0;
        initialStatus[index] = 'pending';
      });
      
      setUploadProgress(initialProgress);
      setUploadStatus(initialStatus);
      
      const results: UploadResponse[] = [];
      let completedCount = 0;
      
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        try {
          // Set file as uploading
          setUploadStatus(prev => ({ ...prev, [i]: 'uploading' }));
          setUploadProgress(prev => ({ ...prev, [i]: 0 }));
          
          const metadata: UploadMetadata = {
            folder_id: selectedFolder || undefined,
            tags: tags ? tags.split(',').map(tag => tag.trim()) : [],
            is_public: isPublic
          };
          
          // Simulate progress for better UX (since we can't track actual upload progress easily)
          const progressInterval = setInterval(() => {
            setUploadProgress(prev => {
              const current = prev[i] || 0;
              if (current < 90) {
                return { ...prev, [i]: current + Math.random() * 10 };
              }
              return prev;
            });
          }, 200);
          
          console.log(`About to upload file ${i}: ${file.name}`);
          const result = await uploadFile(file, token, metadata);
          console.log(`Upload successful for file ${i}: ${file.name}`);
          results.push(...result);
          
          // Complete the progress
          clearInterval(progressInterval);
          setUploadProgress(prev => ({ ...prev, [i]: 100 }));
          setUploadStatus(prev => ({ ...prev, [i]: 'completed' }));
          
          completedCount++;
          setMessage(`Uploading... ${completedCount}/${files.length} files completed`);
          
        } catch (error) {
          console.log(`CATCH BLOCK REACHED for file ${i}: ${file.name}`, error);
          setUploadStatus(prev => ({ ...prev, [i]: 'error' }));
          
          // Handle quota exceeded error specifically
          if (error instanceof Error && error.message.includes('quota exceeded')) {
            console.log('Quota exceeded error detected:', error);
            type QuotaError = Error & { quotaData?: { quota_used: number; quota_limit: number; file_size?: number } };
            const withQuota = error as QuotaError;
            console.log('Error quotaData:', withQuota.quotaData);
            // Check if we have quota data attached to the error
            const quotaData = withQuota.quotaData;
            if (quotaData && quotaData.quota_used !== undefined && quotaData.quota_limit !== undefined) {
              console.log('Using quota data from error:', quotaData);
              const used = quotaData.quota_used;
              const limit = quotaData.quota_limit;
              const fileSize = quotaData.file_size || 0;
              const usedMB = formatBytes(used);
              const limitMB = formatBytes(limit);
              const fileSizeMB = formatBytes(fileSize);
              const remainingMB = formatBytes(limit - used);
              const percent = ((used / limit) * 100).toFixed(1);
              
              setMessage(`❌ Quota exceeded for "${file.name}" (${fileSizeMB}). Used: ${usedMB} / ${limitMB} (${percent}%). Remaining: ${remainingMB}`);
            } else {
              setMessage(`❌ Quota exceeded for "${file.name}". Please delete some files to free up space.`);
            }
          } else {
            // Handle any other error
            setMessage(`❌ Failed to upload "${file.name}": ${error instanceof Error ? error.message : 'Unknown error'}`);
          }
        }
      }
      
      // Check if all uploads were successful
      const hasErrors = Object.values(uploadStatus).some(status => status === 'error');
      
      if (hasErrors) {
        setMessage(`⚠️ Upload completed with some errors. ${completedCount}/${files.length} files uploaded successfully.`);
      } else {
        setMessage(`✅ Uploaded ${results.length} files successfully!`);
        setFiles([]);
        setTags("");
        setIsPublic(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
      
      // Reload folders and stats
      loadFolders(token);
      loadStorageStats(token);
      
    } catch (error) {
      setMessage(`❌ Upload failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !token) return;
    
    try {
      await createFolder(newFolderName.trim(), selectedFolder || undefined, token);
      setMessage("✅ Folder created successfully!");
      setNewFolderName("");
      loadFolders(token);
    } catch (error) {
      setMessage("❌ Failed to create folder.");
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatBytes = (bytes: number) => {
    return (bytes / 1024 / 1024).toFixed(1) + 'MB';
  };

  const removeFile = (indexToRemove: number) => {
    setFiles(prevFiles => prevFiles.filter((_, index) => index !== indexToRemove));
    // Clean up upload states for removed file
    setUploadProgress(prev => {
      const newProgress = { ...prev };
      delete newProgress[indexToRemove];
      return newProgress;
    });
    setUploadStatus(prev => {
      const newStatus = { ...prev };
      delete newStatus[indexToRemove];
      return newStatus;
    });
  };

  const clearAllFiles = () => {
    setFiles([]);
    setUploadProgress({});
    setUploadStatus({});
    setIsUploading(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-6xl bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-4 sm:p-6 lg:p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2">Upload Files</h1>
            <p className="text-gray-300">Upload and organize your files with smart deduplication</p>
          </div>
          <Link
            href="/files"
            className="flex items-center gap-2 px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition"
          >
            <ArrowLeft size={16} />
            Back to Files
          </Link>
        </div>
        
        {message && (
          <div className="mb-6 p-4 rounded-lg bg-blue-500/20 text-blue-200 text-center">
            {message}
          </div>
        )}

        {/* Storage Stats */}
        {storageStats && (
          <div className="mb-8">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
              <div className="bg-white/5 rounded-lg p-4 text-center">
                <div className="text-2xl font-bold text-white">{storageStats.file_count}</div>
                <div className="text-gray-300 text-sm">Total Files</div>
              </div>
              <div className="bg-white/5 rounded-lg p-4 text-center">
                <div className="text-2xl font-bold text-white">{formatFileSize(storageStats.total_storage_used)}</div>
                <div className="text-gray-300 text-sm">Storage Used</div>
              </div>
              <div className="bg-white/5 rounded-lg p-4 text-center">
                <div className="text-2xl font-bold text-white">{formatFileSize(storageStats.original_storage_used)}</div>
                <div className="text-gray-300 text-sm">Original Size</div>
              </div>
            </div>
            
            {/* Quota Information */}
            <div className="bg-white/5 rounded-lg p-4">
              <div className="text-center">
                <div className="text-gray-300 text-sm mb-2">Storage Quota</div>
                <div className="text-white font-bold text-lg">
                  {formatFileSize(storageStats.total_storage_used)} / 10.0 MB
                </div>
                <div className="w-full bg-gray-700 rounded-full h-2 mt-2">
                  <div
                    className="h-2 bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-300"
                    style={{ 
                      width: `${Math.min((storageStats.total_storage_used / (10 * 1024 * 1024)) * 100, 100)}%` 
                    }}
                  />
                </div>
                <div className="text-xs text-gray-400 mt-1">
                  {((storageStats.total_storage_used / (10 * 1024 * 1024)) * 100).toFixed(1)}% used
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Folder Management */}
        <div className="mb-8">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2">
            <FolderPlus size={24} />
            Folder Management
          </h2>
          
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <div className="flex-1">
              <input
                type="text"
                placeholder="New folder name"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                className="w-full px-4 py-2 rounded-lg bg-white/10 border border-white/20 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              onClick={handleCreateFolder}
              className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition flex items-center gap-2 cursor-pointer"
            >
              <FolderPlus size={20} />
              Create Folder
            </button>
          </div>

          {/* Folder List */}
          {folders && folders.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {folders.map(folder => (
                  <div key={folder.id} className="bg-white/5 rounded-lg p-4 flex items-center gap-3">
                    <FolderPlus size={20} className="text-indigo-400" />
                    <div className="flex-1">
                      <div className="text-white font-medium">{folder.name}</div>
                      <div className="text-gray-400 text-sm">{new Date(folder.created_at).toLocaleDateString()}</div>
                    </div>
                  </div>
              ))}
            </div>
          )}
        </div>

        {/* File Upload */}
        <div className="mb-8">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center gap-2">
            <Upload size={24} />
            Upload Files
          </h2>
          
          <div className="space-y-4">
            <div
              className={`relative w-full rounded-lg border-2 border-dashed ${
              files.length > 0 ? "border-indigo-500" : "border-white/20"
              } bg-white/10 flex flex-col items-center justify-center py-10 cursor-pointer transition hover:border-indigo-400`}
              onDragOver={e => {
              e.preventDefault();
              e.stopPropagation();
              }}
              onDrop={e => {
              e.preventDefault();
              e.stopPropagation();
              const droppedFiles = Array.from(e.dataTransfer.files || []);
              setFiles(prevFiles => [...prevFiles, ...droppedFiles]);
              }}
              onClick={() => fileInputRef.current?.click()}
              tabIndex={0}
              role="button"
              aria-label="Drag and drop files here or click to select"
            >
              <input
              id="file-input"
              ref={fileInputRef}
              type="file"
              multiple
              onChange={(e) => {
                const newFiles = Array.from(e.target.files || []);
                setFiles(prevFiles => [...prevFiles, ...newFiles]);
                if (fileInputRef.current) {
                fileInputRef.current.value = '';
                }
              }}
              className="hidden"
              aria-label="Select files to upload"
              />
              <div className="flex flex-col items-center">
              <Upload size={40} className="text-indigo-400 mb-2" />
              <span className="text-white font-semibold text-lg">
                Drag & drop files here
              </span>
              <span className="text-gray-400 text-sm mt-1">
                or click to select files
              </span>
              </div>
              {files.length > 0 && (
              <div className="absolute top-2 right-2 bg-indigo-600 text-white px-3 py-1 rounded-lg text-xs">
                {files.length} file{files.length !== 1 ? "s" : ""} selected
              </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
              <div className="flex-1">
                <label htmlFor="folder-select" className="sr-only">Select folder</label>
                <select
                  id="folder-select"
                  value={selectedFolder || ""}
                  onChange={(e) => setSelectedFolder(e.target.value ? parseInt(e.target.value) : null)}
                  className="w-full px-4 py-2 rounded-lg bg-white/10 border border-white/20 text-white focus:text-black focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">No folder (root)</option>
                  {folders && folders.map(folder => (
                    <option key={folder.id} value={folder.id}>{folder.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex-1">
                <input
                  type="text"
                  placeholder="Tags (comma-separated)"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  className="w-full px-4 py-2 rounded-lg bg-white/10 border border-white/20 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-white">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="rounded"
                  aria-label="Make files public"
                />
                <Globe size={16} />
                Make public
              </label>
              
              <button
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="text-indigo-400 hover:text-indigo-300 transition flex items-center gap-1"
              >
                <Tag size={16} />
                {showAdvanced ? "Hide" : "Show"} Advanced
              </button>
            </div>

            {showAdvanced && (
              <div className="bg-white/5 rounded-lg p-4 space-y-3">
                <div className="text-sm text-gray-300">
                  <strong>Advanced Options:</strong>
                </div>
                <div className="text-xs text-gray-400 space-y-1">
                  <div>• Files are automatically deduplicated based on content</div>
                  <div>• Duplicate files share storage space</div>
                  <div>• You can organize files into folders</div>
                  <div>• Tags help with searching and categorization</div>
                </div>
              </div>
            )}

            <button
              onClick={handleUpload}
              disabled={!files || !files.length || !token || isUploading}
              className="w-full px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
            >
              {isUploading ? (
                <>
                  <Loader2 size={20} className="animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload size={20} />
                  Upload {files?.length || 0} file{(files?.length || 0) !== 1 ? 's' : ''}
                </>
              )}
            </button>
          </div>

          {/* Overall Progress */}
          {isUploading && files && files.length > 0 && (
            <div className="mt-4 bg-white/5 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-lg font-medium text-white">Upload Progress</h3>
                <span className="text-sm text-gray-400">
                  {Object.values(uploadStatus).filter(status => status === 'completed').length} / {files.length} completed
                </span>
              </div>
              <div className="w-full bg-gray-700 rounded-full h-3">
                <div
                  className="h-3 bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-300"
                  style={{ 
                    width: `${(Object.values(uploadStatus).filter(status => status === 'completed').length / files.length) * 100}%` 
                  }}
                />
              </div>
            </div>
          )}

          {/* Selected Files Preview */}
          {files && files.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-lg font-medium text-white">Selected Files ({files.length}):</h3>
                <button
                  onClick={clearAllFiles}
                  className="flex items-center gap-1 px-3 py-1 text-red-400 hover:text-red-300 hover:bg-red-500/20 transition-all duration-200 rounded-lg text-sm"
                >
                  <Trash2 size={14} />
                  Clear All
                </button>
              </div>
              <div className="space-y-2">
                {files && files.map((file, index) => {
                  const status = uploadStatus[index] || 'pending';
                  const progress = uploadProgress[index] || 0;
                  
                  const getStatusIcon = () => {
                    switch (status) {
                      case 'completed':
                        return <CheckCircle size={16} className="text-green-400" />;
                      case 'error':
                        return <AlertCircle size={16} className="text-red-400" />;
                      case 'uploading':
                        return <Loader2 size={16} className="text-blue-400 animate-spin" />;
                      default:
                        return <Upload size={16} className="text-indigo-400" />;
                    }
                  };

                  const getStatusColor = () => {
                    switch (status) {
                      case 'completed':
                        return 'bg-green-500/20';
                      case 'error':
                        return 'bg-red-500/20';
                      case 'uploading':
                        return 'bg-blue-500/20';
                      default:
                        return 'bg-indigo-500/20';
                    }
                  };

                  return (
                    <div key={index} className="bg-white/5 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 ${getStatusColor()} rounded flex items-center justify-center`}>
                            {getStatusIcon()}
                          </div>
                          <div>
                            <div className="text-white font-medium">{file.name}</div>
                            <div className="text-gray-400 text-sm">{formatFileSize(file.size)}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {status === 'completed' && (
                            <span className="text-green-400 text-sm font-medium">Completed</span>
                          )}
                          {status === 'error' && (
                            <span className="text-red-400 text-sm font-medium">Failed</span>
                          )}
                          {status === 'uploading' && (
                            <span className="text-blue-400 text-sm font-medium">
                              {Math.round(progress)}%
                            </span>
                          )}
                          {status === 'pending' && (
                            <span className="text-gray-400 text-sm">Pending</span>
                          )}
                          <button
                            onClick={() => removeFile(index)}
                            className="text-red-400 hover:text-red-300 hover:bg-red-500/20 transition-all duration-200 p-1 rounded"
                            title="Remove file"
                            disabled={status === 'uploading'}
                          >
                            <X size={16} />
                          </button>
                        </div>
                      </div>
                      
                      {/* Progress Bar */}
                      {(status === 'uploading' || status === 'completed') && (
                        <div className="w-full bg-gray-700 rounded-full h-2 mb-2">
                          <div
                            className={`h-2 rounded-full transition-all duration-300 ${
                              status === 'completed' ? 'bg-green-500' : 'bg-blue-500'
                            }`}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
