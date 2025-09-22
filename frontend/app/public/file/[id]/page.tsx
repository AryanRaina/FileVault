'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { getPublicFileUrl } from '../../../../utils/api';
import { Download, FileText, Image as ImageIcon, Video, Music, Archive, FileSpreadsheet, Presentation, Shield, Globe, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

// interface PublicFileInfo {
//   id: string;
//   filename: string;
//   original_size: number;
//   uploaded_size: number;
//   upload_date: string;
//   downloads: number;
//   mime: string;
//   tags: string[];
//   owner_email: string;
// }

export default function PublicFilePage() {
  const params = useParams();
  const fileId = params.id as string;
  
  // const [fileInfo, setFileInfo] = useState<PublicFileInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!fileId) return;
    
    // For now, we'll create a simple interface that triggers download
    // In a real implementation, you might want to fetch file metadata first
    setLoading(false);
  }, [fileId]);

  // const formatFileSize = (bytes: number) => {
  //   if (bytes === 0) return '0 Bytes';
  //   const k = 1024;
  //   const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  //   const i = Math.floor(Math.log(bytes) / Math.log(k));
  //   return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  // };

  const getFileIcon = (mime: string) => {
  if (mime.startsWith('image/')) return <ImageIcon className="w-8 h-8 text-blue-400" />;
    if (mime.startsWith('video/')) return <Video className="w-8 h-8 text-purple-400" />;
    if (mime.startsWith('audio/')) return <Music className="w-8 h-8 text-green-400" />;
    if (mime.includes('pdf')) return <FileText className="w-8 h-8 text-red-400" />;
    if (mime.includes('word')) return <FileText className="w-8 h-8 text-blue-400" />;
    if (mime.includes('excel') || mime.includes('spreadsheet')) return <FileSpreadsheet className="w-8 h-8 text-green-400" />;
    if (mime.includes('powerpoint') || mime.includes('presentation')) return <Presentation className="w-8 h-8 text-orange-400" />;
    if (mime.includes('zip') || mime.includes('rar') || mime.includes('7z')) return <Archive className="w-8 h-8 text-yellow-400" />;
    return <FileText className="w-8 h-8 text-gray-400" />;
  };

  // const getMimeDisplayName = (mime: string) => {
  //   if (mime.startsWith('image/')) return 'Image';
  //   if (mime.startsWith('video/')) return 'Video';
  //   if (mime.startsWith('audio/')) return 'Audio';
  //   if (mime.includes('pdf')) return 'PDF Document';
  //   if (mime.includes('word')) return 'Word Document';
  //   if (mime.includes('excel') || mime.includes('spreadsheet')) return 'Spreadsheet';
  //   if (mime.includes('powerpoint') || mime.includes('presentation')) return 'Presentation';
  //   if (mime.includes('zip') || mime.includes('rar') || mime.includes('7z')) return 'Archive';
  //   return 'Document';
  // };

  const handleDownload = async () => {
    try {
      setDownloading(true);
      const downloadUrl = getPublicFileUrl(fileId);
      
      // Create a temporary link and trigger download
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = ''; // Let the browser determine filename
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      setError('Failed to download file');
      console.error('Download error:', err);
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-400 mx-auto mb-4"></div>
          <p className="text-gray-300">Preparing download...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center">
        <div className="bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-8 text-center max-w-md w-full mx-4">
          <div className="text-red-400 text-6xl mb-4">⚠️</div>
          <h1 className="text-2xl font-bold text-white mb-2">Download Failed</h1>
          <p className="text-gray-300 mb-6">{error}</p>
          <div className="space-y-3">
            <button 
              onClick={() => window.location.reload()} 
              className="w-full bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors font-medium"
            >
              Try Again
            </button>
            <Link
              href="/"
              className="block w-full bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-700 transition-colors font-medium"
            >
              Go to File Vault
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
      <div className="max-w-2xl w-full">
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
            Public File Download
          </h1>
          <p className="text-gray-300">
            Securely shared via File Vault
          </p>
        </div>

        {/* Main download card */}
        <div className="bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-8 text-center border border-white/20">
          {/* File icon */}
          <div className="flex justify-center mb-6">
            <div className="bg-white/5 p-6 rounded-full border border-white/10">
              {getFileIcon('application/octet-stream')}
            </div>
          </div>
          
          {/* File info */}
          <div className="mb-8">
            <h2 className="text-xl font-semibold text-white mb-2">
              Ready to Download
            </h2>
            <p className="text-gray-300 mb-4">
              This file has been securely shared with you. Click the button below to start your download.
            </p>
            
            {/* File details */}
            <div className="bg-white/5 rounded-lg p-4 mb-6 border border-white/10">
              <div className="flex items-center justify-center gap-2 text-gray-300 text-sm">
                <Globe size={16} />
                <span>Public File</span>
                <span>•</span>
                <Shield size={16} />
                <span>Secure Download</span>
              </div>
            </div>
          </div>
          
          {/* Download button */}
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="w-full bg-indigo-600 text-white px-8 py-4 rounded-xl hover:bg-indigo-700 disabled:bg-indigo-500 disabled:cursor-not-allowed transition-all duration-200 font-medium text-lg shadow-lg hover:shadow-xl transform hover:scale-[1.02] disabled:transform-none"
          >
            {downloading ? (
              <div className="flex items-center justify-center gap-3">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                <span>Preparing Download...</span>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-3">
                <Download size={20} />
                <span>Download File</span>
              </div>
            )}
          </button>
          
          {/* Footer info */}
          <div className="mt-6 pt-6 border-t border-white/10">
            <p className="text-xs text-gray-400">
              Files are scanned for security and downloaded directly from File Vault servers
            </p>
          </div>
        </div>

        {/* Additional info */}
        <div className="mt-8 text-center">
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
