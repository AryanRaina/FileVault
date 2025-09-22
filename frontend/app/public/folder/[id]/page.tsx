'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { getPublicFolderContents, getPublicFileUrl } from '../../../../utils/api';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

interface PublicFile {
  id: string;
  filename: string;
  original_size: number;
  uploaded_size: number;
  upload_date: string;
  downloads: number;
  mime: string;
  tags: string[];
  owner_email: string;
}

interface PublicSubfolder {
  id: string;
  name: string;
  created_at: string;
  owner_email: string;
}

interface PublicFolderData {
  folder: {
    id: string;
    name: string;
    owner_id: number;
    created_at: string;
  };
  files: PublicFile[];
  subfolders: PublicSubfolder[];
  is_public: boolean;
}

export default function PublicFolderPage() {
  const params = useParams();
  const folderId = params.id as string;
  
  const [folderData, setFolderData] = useState<PublicFolderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!folderId) return;
    
    const fetchFolderData = async () => {
      try {
        setLoading(true);
        console.log('Fetching folder data for ID/Hash:', folderId);
        
        // Try as hash first, then as ID for backward compatibility
        let data;
        try {
          data = await getPublicFolderContents(folderId);
        } catch (error) {
          // If hash fails and folderId looks like a number, try as numeric ID
          if (/^\d+$/.test(folderId)) {
            console.log('Hash access failed, trying as numeric ID for backward compatibility');
            data = await getPublicFolderContents(folderId);
          } else {
            throw error;
          }
        }
        
        console.log('Folder data received:', data);
        
        // Ensure arrays are defined (handle null values from backend)
        const safeData = {
          ...data,
          files: data.files || [],
          subfolders: data.subfolders || []
        };
        
        setFolderData(safeData);
        setError(null);
      } catch (err) {
        console.error('Error fetching folder data:', err);
        setError(err instanceof Error ? err.message : 'Failed to load folder');
      } finally {
        setLoading(false);
      }
    };

    fetchFolderData();
  }, [folderId]);

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getFileIcon = (mime: string) => {
    if (mime.startsWith('image/')) return '🖼️';
    if (mime.startsWith('video/')) return '🎥';
    if (mime.startsWith('audio/')) return '🎵';
    if (mime.includes('pdf')) return '📄';
    if (mime.includes('word')) return '📝';
    if (mime.includes('excel') || mime.includes('spreadsheet')) return '📊';
    if (mime.includes('powerpoint') || mime.includes('presentation')) return '📽️';
    if (mime.includes('zip') || mime.includes('rar') || mime.includes('7z')) return '📦';
    return '📄';
  };

  const handleFileDownload = (file: PublicFile) => {
    const downloadUrl = getPublicFileUrl(file.id);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = file.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleFolderClick = (subfolder: PublicSubfolder) => {
    // Note: This will need to be updated to use hashes once backend is updated
    window.location.href = `/public/folder/${subfolder.id}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-400 mx-auto mb-4"></div>
          <p className="text-gray-300">Loading folder contents...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
        <div className="text-center">
          <div className="text-red-400 text-6xl mb-4">⚠️</div>
          <h1 className="text-2xl font-bold text-white mb-2">Access Denied</h1>
          <p className="text-gray-300 mb-4">{error}</p>
          <button 
            onClick={() => window.location.reload()} 
            className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!folderData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
        <div className="text-center">
          <div className="text-gray-400 text-6xl mb-4">📁</div>
          <h1 className="text-2xl font-bold text-white mb-2">Folder Not Found</h1>
          <p className="text-gray-300">This folder may not exist or may not be publicly accessible.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 px-4 py-8">
      <div className="max-w-7xl mx-auto">
        {/* Header with branding */}
        <div className="text-center mb-8">
          <Link 
            href="/" 
            className="inline-flex items-center gap-2 text-white/80 hover:text-white transition-colors mb-4"
          >
            <ArrowLeft size={20} />
            <span className="font-medium">File Vault</span>
          </Link>
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-2">
            Public Folder
          </h1>
          <p className="text-gray-300">
            Securely shared via File Vault
          </p>
        </div>

        {/* Folder Header */}
        <div className="bg-white/10 backdrop-blur-md rounded-2xl shadow-xl border border-white/20 mb-8">
          <div className="px-6 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="text-2xl">📁</div>
                <div>
                  <h2 className="text-2xl font-bold text-white">{folderData.folder.name}</h2>
                  <p className="text-sm text-gray-300">
                    Shared by {folderData.folder.owner_id} • {formatDate(folderData.folder.created_at)}
                  </p>
                </div>
              </div>
              <div className="text-sm text-gray-300">
                Public Folder
              </div>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="space-y-8">
          {/* Subfolders */}
          {folderData.subfolders && folderData.subfolders.length > 0 && (
            <div>
              <h3 className="text-lg font-semibold text-white mb-4">Folders</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {folderData.subfolders.map((subfolder) => (
                  <div
                    key={subfolder.id}
                    onClick={() => handleFolderClick(subfolder)}
                    className="bg-white/10 backdrop-blur-md rounded-lg border border-white/20 p-4 hover:bg-white/20 hover:border-indigo-300 cursor-pointer transition-all duration-200"
                  >
                    <div className="flex items-center space-x-3">
                      <div className="text-2xl">📁</div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {subfolder.name}
                        </p>
                        <p className="text-xs text-gray-300">
                          {formatDate(subfolder.created_at)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Files */}
          {folderData.files && folderData.files.length > 0 ? (
            <div>
              <h3 className="text-lg font-semibold text-white mb-4">
                Files ({folderData.files.length})
              </h3>
              <div className="bg-white/10 backdrop-blur-md rounded-2xl border border-white/20 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-white/20">
                    <thead className="bg-white/5">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                          Name
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                          Size
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                          Downloads
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                          Uploaded
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {folderData.files.map((file) => (
                        <tr key={file.id} className="hover:bg-white/5">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center min-w-0">
                              <div className="text-xl mr-3 flex-shrink-0">{getFileIcon(file.mime)}</div>
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-white max-w-[20rem] truncate" title={file.filename}>
                                  {file.filename}
                                </div>
                                <div className="text-xs text-gray-400 max-w-[16rem] truncate" title={file.mime}>
                                  {file.mime}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">
                            {formatFileSize(file.original_size)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">
                            {file.downloads}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-400">
                            {formatDate(file.upload_date)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                            <button
                              onClick={() => handleFileDownload(file)}
                              className="bg-indigo-600 text-white px-3 py-1 rounded-md hover:bg-indigo-700 transition-colors text-xs"
                            >
                              Download
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-12">
              <div className="text-gray-400 text-6xl mb-4">📄</div>
              <h3 className="text-lg font-medium text-white mb-2">No files in this folder</h3>
              <p className="text-gray-300">This folder doesn&apos;t contain any public files yet.</p>
            </div>
          )}

          {/* Empty state when no subfolders and no files */}
          {(!folderData.subfolders || folderData.subfolders.length === 0) && (!folderData.files || folderData.files.length === 0) && (
            <div className="text-center py-12">
              <div className="text-gray-400 text-6xl mb-4">📁</div>
              <h3 className="text-lg font-medium text-white mb-2">Empty folder</h3>
              <p className="text-gray-300">This folder doesn&apos;t contain any files or subfolders.</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-12 text-center">
          <p className="text-gray-400 text-sm">
            Need your own secure file storage?{' '}
            <Link href="/" className="text-indigo-400 hover:text-indigo-300 transition-colors">
              Get started with File Vault
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
