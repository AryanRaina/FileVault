"use client";

import { useEffect, useMemo, useState } from "react";
import {
  listFiles,
  getGlobalStats,
  promoteToAdmin,
  revokeAdmin,
  FileMeta,
  adminDeleteFile,
} from "../../utils/api";
import { useAuth } from "../../contexts/AuthContext";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import Link from "next/link";
import { BarChart3, Users, FileText, Download, Globe, Lock, Database, Trash2 } from "lucide-react";

export default function AdminPage() {
  return (
    <ProtectedRoute requireAdmin={true}>
      <AdminPageContent />
    </ProtectedRoute>
  );
}

function AdminPageContent() {
  const { token } = useAuth();
  const [files, setFiles] = useState<FileMeta[]>([]);
  type GlobalStats = {
    total_files: number;
    total_users: number;
    total_storage_used: number;
    original_storage_used: number;
    storage_savings: number;
    storage_savings_percent: number;
    public_files: number;
    total_downloads: number;
  };
  const [globalStats, setGlobalStats] = useState<GlobalStats | null>(null);
  const [message, setMessage] = useState<string>("");
  const [sortBy, setSortBy] = useState<string>("");
  const [filterPublic, setFilterPublic] = useState<boolean | null>(null);
  const [promoteEmail, setPromoteEmail] = useState<string>("");
  const [revokeEmail, setRevokeEmail] = useState<string>("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [targetFile, setTargetFile] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (token) {
      loadAdminData(token);
    }
  }, [token]);

  const loadAdminData = async (token: string) => {
    try {
      const [filesData, stats] = await Promise.all([
        listFiles(token),
        getGlobalStats(token)
      ]);
      setFiles(filesData);
      setGlobalStats(stats);
    } catch (error) {
      console.error("Failed to load admin data:", error);
      setMessage("❌ Failed to load admin data. Make sure you have admin privileges.");
    }
  };

  // ===== Helpers =====
  const formatBytes = (n: number) => {
    if (!n || n <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"] as const;
    const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
    const v = n / Math.pow(1024, i);
    return `${v.toFixed(i === 0 ? 0 : v < 10 ? 2 : 1)} ${units[i]}`;
  };

  const daysAgo = (d: Date, days: number) => {
    const x = new Date(d);
    x.setDate(x.getDate() - days);
    x.setHours(0, 0, 0, 0);
    return x;
  };

  // ===== Derived analytics =====
  const publicCount = useMemo(() => {
    if (!globalStats) return 0;
    return Number(globalStats.public_files || 0);
  }, [globalStats]);

  const privateCount = useMemo(() => {
    if (!globalStats) return 0;
    const total = Number(globalStats.total_files || 0);
    return Math.max(0, total - publicCount);
  }, [globalStats, publicCount]);

  const uploadsSeries = useMemo(() => {
    // Last 14 days uploads per day
    const now = new Date();
    const buckets = new Map<string, number>();
    for (let i = 0; i < 14; i++) {
      const d = daysAgo(now, 13 - i);
      const key = d.toISOString().slice(0, 10);
      buckets.set(key, 0);
    }
    (files || []).forEach(f => {
      const key = new Date(f.upload_date).toISOString().slice(0, 10);
      if (buckets.has(key)) buckets.set(key, (buckets.get(key) || 0) + 1);
    });
    const labels: string[] = [];
    const values: number[] = [];
    buckets.forEach((v, k) => {
      labels.push(k.slice(5)); // MM-DD
      values.push(v);
    });
    const max = Math.max(1, ...values);
    return { labels, values, max };
  }, [files]);

  const topDownloads = useMemo(() => {
    const arr = [...(files || [])]
      .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
      .slice(0, 7);
    const max = Math.max(1, ...arr.map(x => x.downloads || 0));
    return { items: arr, max };
  }, [files]);

  const owners = useMemo(() => {
    const map = new Map<string, { count: number; bytes: number }>();
    (files || []).forEach(f => {
      const key = f.owner_email || "unknown";
      const prev = map.get(key) || { count: 0, bytes: 0 };
      map.set(key, { count: prev.count + 1, bytes: prev.bytes + (f.original_size || 0) });
    });
    const list = Array.from(map.entries()).map(([owner, v]) => ({ owner, ...v }));
    const topByCount = [...list].sort((a, b) => b.count - a.count).slice(0, 7);
    const maxCount = Math.max(1, ...topByCount.map(x => x.count));
    const topByBytes = [...list].sort((a, b) => b.bytes - a.bytes).slice(0, 7);
    const maxBytes = Math.max(1, ...topByBytes.map(x => x.bytes));
    return { topByCount, maxCount, topByBytes, maxBytes };
  }, [files]);

  const storageEfficiency = useMemo(() => {
    if (!globalStats) return null;
    const original = Number(globalStats.original_storage_used || 0);
    const used = Number(globalStats.total_storage_used || 0);
    const savings = Math.max(0, original - used);
    const pct = original > 0 ? (savings / original) * 100 : 0;
    return { original, used, savings, pct };
  }, [globalStats]);

  const applySorting = (data: FileMeta[]) => {
    if (!data || data.length === 0) return data || [];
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
      case "date":
        sorted.sort((a, b) => new Date(a.upload_date).getTime() - new Date(b.upload_date).getTime());
        break;
    }
    return sorted;
  };

  const applyFiltering = (data: FileMeta[]) => {
    if (!data) return [];
    if (filterPublic === null) return data;
    return data.filter(file => file.is_public === filterPublic);
  };

  const displayFiles = applySorting(applyFiltering(files || []));

  const handlePromoteUser = async () => {
    if (!promoteEmail.trim()) {
      setMessage("❌ Please enter an email address");
      return;
    }

    try {
      await promoteToAdmin(promoteEmail.trim(), token!);
      setMessage("✅ User promoted to admin successfully!");
      setPromoteEmail("");
    } catch (error) {
      setMessage(`❌ Failed to promote user: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const handleRevokeAdmin = async () => {
    if (!revokeEmail.trim()) {
      setMessage("❌ Please enter an email address");
      return;
    }
    try {
      await revokeAdmin(revokeEmail.trim(), token!);
      setMessage("✅ Admin access revoked successfully!");
      setRevokeEmail("");
    } catch (error) {
      setMessage(`❌ Failed to revoke admin: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  // (Previous direct delete handler replaced by modal flow)
  
  const openDeleteConfirm = (id: string, name: string) => {
    setTargetFile({ id, name });
    setConfirmOpen(true);
  };

  const closeDeleteConfirm = () => {
    if (deletingId) return; // prevent closing while in progress
    setConfirmOpen(false);
    setTargetFile(null);
  };

  const confirmDelete = async () => {
    if (!token || !targetFile) return;
    const id = targetFile.id;
    try {
      setDeletingId(id);
      await adminDeleteFile(id, token);
      setFiles(prev => (prev || []).filter(f => String(f.id) !== id));
      setMessage("✅ File deleted successfully");
      setConfirmOpen(false);
      setTargetFile(null);
    } catch (e) {
      setMessage(`❌ Delete failed: ${e instanceof Error ? e.message : 'Unknown error'}`);
    } finally {
      setDeletingId(null);
    }
  };


  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-7xl bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-4 sm:p-6 lg:p-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-6 text-center flex items-center justify-center gap-3">
          <Database size={28} /> Admin Panel
        </h1>

        {/* Analytics Overview */}
        {globalStats && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8">
            {/* Public vs Private Donut */}
            <div className="lg:col-span-4 bg-white/5 rounded-xl p-4 sm:p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Sharing Overview</h3>
              <div className="flex items-center gap-4">
                <Donut publicCount={publicCount} privateCount={privateCount} size={120} />
                <div className="flex-1 space-y-2 text-sm">
                  <Legend color="#22c55e" label="Public" value={publicCount} />
                  <Legend color="#64748b" label="Private" value={privateCount} />
                  <div className="text-gray-300 mt-2">
                    Total: <span className="text-white font-semibold">{globalStats.total_files}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Uploads over time */}
            <div className="lg:col-span-8 bg-white/5 rounded-xl p-4 sm:p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Uploads (last 14 days)</h3>
              <LineChart labels={uploadsSeries.labels} values={uploadsSeries.values} max={uploadsSeries.max} />
            </div>
          </div>
        )}
        {/* Storage Efficiency and Contributors */}
        {globalStats && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8">
            <div className="lg:col-span-6 bg-white/5 rounded-xl p-4 sm:p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Storage Efficiency</h3>
              {storageEfficiency && (
                <div>
                  <div className="text-sm text-gray-300 mb-3">
                    Savings: <span className="text-green-400 font-semibold">{storageEfficiency.pct.toFixed(1)}%</span>
                  </div>
                  <svg width="100%" height="14" viewBox="0 0 100 14" className="mb-2" role="img" aria-label="Storage savings">
                    <rect x="0" y="2" width="100" height="10" rx="5" fill="#374151" />
                    <rect
                      x="0"
                      y="2"
                      height="10"
                      rx="5"
                      width={`${Math.min(100, (storageEfficiency.savings / Math.max(1, storageEfficiency.original)) * 100)}`}
                      fill="#10b981"
                    />
                  </svg>
                  <div className="grid grid-cols-3 gap-3 text-sm text-gray-300">
                    <div>
                      <div className="text-white font-semibold">{formatBytes(storageEfficiency.original)}</div>
                      <div>Original</div>
                    </div>
                    <div>
                      <div className="text-white font-semibold">{formatBytes(storageEfficiency.used)}</div>
                      <div>Stored</div>
                    </div>
                    <div>
                      <div className="text-white font-semibold">{formatBytes(storageEfficiency.savings)}</div>
                      <div>Saved</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="lg:col-span-6 bg-white/5 rounded-xl p-4 sm:p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Top Contributors (by files)</h3>
              <BarList
                items={owners.topByCount.map(o => ({
                  label: o.owner,
                  value: o.count,
                  hint: `${o.count} files`
                }))}
                max={owners.maxCount}
                color="#60a5fa"
              />
            </div>
          </div>
        )}

        {/* Top Downloads and Storage by Owner */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-10">
          <div className="lg:col-span-6 bg-white/5 rounded-xl p-4 sm:p-6">
            <h3 className="text-lg font-semibold text-white mb-4">Top Downloads</h3>
            <BarList
              items={topDownloads.items.map(f => ({
                label: f.filename,
                value: f.downloads || 0,
                hint: `${f.owner_email}`
              }))}
              max={topDownloads.max}
              color="#f59e0b"
            />
          </div>
          <div className="lg:col-span-6 bg-white/5 rounded-xl p-4 sm:p-6">
            <h3 className="text-lg font-semibold text-white mb-4">Top Storage (by owner)</h3>
            <BarList
              items={owners.topByBytes.map(o => ({
                label: o.owner,
                value: o.bytes,
                hint: formatBytes(o.bytes)
              }))}
              max={owners.maxBytes}
              color="#34d399"
            />
          </div>
        </div>

        {/* User Management */}
        <div className="bg-white/5 rounded-xl p-4 sm:p-6 mb-8">
          <h3 className="text-lg sm:text-xl font-semibold text-white flex items-center gap-2 mb-6">
            <Users size={24} /> User Management
          </h3>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row gap-4 items-end">
              <div className="flex-1">
                <label className="block text-gray-300 text-sm mb-2">Promote User to Admin</label>
                <input
                  type="email"
                  value={promoteEmail}
                  onChange={(e) => setPromoteEmail(e.target.value)}
                  placeholder="Enter user email"
                  className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-400 border border-white/30 focus:border-indigo-500 focus:outline-none text-sm sm:text-base"
                />
              </div>
              <button
                onClick={handlePromoteUser}
                className="px-6 py-2 rounded bg-indigo-500 text-white hover:bg-indigo-600 transition text-sm sm:text-base"
              >
                Promote to Admin
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 items-end">
              <div className="flex-1">
                <label className="block text-gray-300 text-sm mb-2">Revoke Admin Access</label>
                <input
                  type="email"
                  value={revokeEmail}
                  onChange={(e) => setRevokeEmail(e.target.value)}
                  placeholder="Enter user email"
                  className="w-full px-4 py-2 rounded bg-white/20 text-white placeholder-gray-400 border border-white/30 focus:border-indigo-500 focus:outline-none text-sm sm:text-base"
                />
              </div>
              <button
                onClick={handleRevokeAdmin}
                className="px-6 py-2 rounded bg-red-600 text-white hover:bg-red-500 transition text-sm sm:text-base"
              >
                Revoke Admin
              </button>
            </div>
          </div>
        </div>

        {/* Global Statistics */}
        {globalStats && (
          <div className="bg-white/5 rounded-xl p-4 sm:p-6 mb-8">
            <h3 className="text-lg sm:text-xl font-semibold text-white flex items-center gap-2 mb-6">
              <BarChart3 size={24} /> Global Statistics
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-6">
              <div className="text-center">
                <div className="text-gray-300 text-xs sm:text-sm">Total Files</div>
                <div className="text-white font-bold text-lg sm:text-2xl">{globalStats.total_files}</div>
              </div>
              <div className="text-center">
                <div className="text-gray-300 text-xs sm:text-sm">Total Users</div>
                <div className="text-white font-bold text-lg sm:text-2xl">{globalStats.total_users}</div>
              </div>
              <div className="text-center">
                <div className="text-gray-300 text-xs sm:text-sm">Storage Used</div>
                <div className="text-white font-bold text-lg sm:text-2xl">
                  {(globalStats.total_storage_used / 1024 / 1024).toFixed(1)} MB
                </div>
              </div>
              <div className="text-center">
                <div className="text-gray-300 text-xs sm:text-sm">Storage Savings</div>
                <div className="text-green-400 font-bold text-lg sm:text-2xl">
                  {globalStats.storage_savings_percent.toFixed(1)}%
                </div>
              </div>
              <div className="text-center">
                <div className="text-gray-300 text-xs sm:text-sm">Public Files</div>
                <div className="text-blue-400 font-bold text-lg sm:text-2xl">{globalStats.public_files}</div>
              </div>
              <div className="text-center">
                <div className="text-gray-300 text-xs sm:text-sm">Total Downloads</div>
                <div className="text-purple-400 font-bold text-lg sm:text-2xl">{globalStats.total_downloads}</div>
              </div>
            </div>
          </div>
        )}

        {/* File Management */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-lg sm:text-xl font-semibold text-white flex items-center gap-2">
              <FileText size={20} /> All Files
            </h2>
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <select
                value={filterPublic === null ? "" : filterPublic.toString()}
                onChange={(e) => setFilterPublic(e.target.value === "" ? null : e.target.value === "true")}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-white text-gray-900 focus:bg-gray-100 focus:text-black transition-colors text-sm sm:text-base"
                title="Filter files by public status"
              >
                <option value="">All Files</option>
                <option value="true">Public Only</option>
                <option value="false">Private Only</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full sm:w-auto px-4 py-2 rounded-lg bg-white text-gray-900 focus:bg-gray-100 focus:text-black transition-colors text-sm sm:text-base"
                title="Sort files by different criteria"
              >
                <option value="">Sort By</option>
                <option value="filename">Filename</option>
                <option value="size">Size</option>
                <option value="downloads">Downloads</option>
                <option value="owner">Owner</option>
                <option value="date">Upload Date</option>
              </select>
            </div>
          </div>

          {message && (
            <div className="bg-red-500/20 border border-red-500 rounded-lg p-3 sm:p-4 text-red-300 text-sm sm:text-base">
              {message}
            </div>
          )}

          {displayFiles.length === 0 ? (
            <p className="text-gray-300 text-center py-8 text-sm sm:text-base">No files found.</p>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-white/20 text-gray-200">
                      <th className="py-3 px-4">S.No</th>
                      <th className="py-3 px-4">Filename</th>
                      <th className="py-3 px-4">Owner</th>
                      <th className="py-3 px-4">Size</th>
                      <th className="py-3 px-4">MIME</th>
                      <th className="py-3 px-4">Downloads</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Upload Date</th>
                      <th className="py-3 px-4">Tags</th>
                      <th className="py-3 px-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayFiles.map((f, i) => (
                      <tr
                        key={f.id}
                        className={`${
                          i % 2 === 0 ? "bg-white/5" : "bg-white/10"
                        } hover:bg-indigo-500/30 transition`}
                      >
                        <td className="py-3 px-4 text-gray-200">{i + 1}</td>
                        <td className="py-3 px-4 text-gray-100">
                          <div className="font-medium">{f.filename}</div>
                          {f.folder_name && (
                            <div className="text-xs text-gray-400">📁 {f.folder_name}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-gray-300">
                          {f.owner_email}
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
                          {f.mime}
                        </td>
                        <td className="py-3 px-4 text-gray-300">
                          <div className="flex items-center gap-1">
                            <Download size={14} />
                            {f.downloads}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-gray-300">
                          <div className="flex items-center gap-1">
                            {f.is_public ? (
                              <Globe size={16} className="text-green-400" />
                            ) : (
                              <Lock size={16} className="text-gray-400" />
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-gray-300 text-sm">
                          {new Date(f.upload_date).toLocaleDateString()}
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
                        <td className="py-3 px-4 space-x-2">
                          <a
                            href={`http://localhost:9090/files/download?id=${f.id}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-indigo-500 text-white text-sm hover:bg-indigo-600 transition shadow-sm"
                          >
                            Download
                          </a>
                          <button
                            onClick={() => openDeleteConfirm(String(f.id), f.filename)}
                            disabled={deletingId === String(f.id)}
                            className="mt-2 inline-flex items-center gap-1 px-3 py-1 rounded-md bg-red-500/90 text-white text-sm hover:bg-red-600 disabled:opacity-60 transition shadow-sm ring-1 ring-red-400/30"
                            title="Delete file"
                          >
                            <Trash2 size={16} />
                            {deletingId === String(f.id) ? 'Deleting…' : 'Delete'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View */}
              <div className="lg:hidden space-y-4">
                {displayFiles.map((f, i) => (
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
                        <div className="text-white flex items-center gap-1">
                          <Download size={12} />
                          {f.downloads}
                        </div>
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

                    <div className="pt-2 flex gap-2">
                      <a
                        href={`http://localhost:9090/files/download?id=${f.id}`}
                        target="_blank"
                        className="flex-1 block px-3 py-2 rounded-md bg-indigo-500 text-white text-xs sm:text-sm hover:bg-indigo-600 transition text-center shadow-sm"
                      >
                        Download
                      </a>
                      <button
                        onClick={() => openDeleteConfirm(String(f.id), f.filename)}
                        disabled={deletingId === String(f.id)}
                        className="px-3 py-2 rounded-md bg-red-500/90 text-white text-xs sm:text-sm hover:bg-red-600 disabled:opacity-60 transition shadow-sm ring-1 ring-red-400/30 inline-flex items-center gap-1"
                        title="Delete file"
                        aria-label="Delete file"
                      >
                        <Trash2 size={14} />
                        {deletingId === String(f.id) ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Navigation */}
        <div className="mt-8 flex flex-col sm:flex-row justify-center gap-4">
          <Link
            href="/files"
            className="px-6 py-2 rounded-lg bg-indigo-500 text-white hover:bg-indigo-600 transition text-sm sm:text-base text-center"
          >
            ← Back to Files
          </Link>
          <Link
            href="/"
            className="px-6 py-2 rounded-lg bg-gray-500 text-white hover:bg-gray-600 transition text-sm sm:text-base text-center"
          >
            ← Home
          </Link>
        </div>

        {/* Delete confirmation modal */}
        {confirmOpen && targetFile && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            {/* Overlay */}
            <div
              className="absolute inset-0 bg-black/60"
              onClick={closeDeleteConfirm}
              aria-hidden
            />
            {/* Dialog */}
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-title"
              className="relative z-10 w-full max-w-md bg-gray-800 rounded-xl border border-white/10 shadow-2xl p-6"
            >
              <h4 id="delete-title" className="text-white font-semibold text-lg mb-1">Delete file?</h4>
              <p className="text-gray-300 text-sm mb-4">
                You are about to delete
                {' '}
                <span className="text-white font-medium">{targetFile.name}</span>.
                {' '}
                This action cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  onClick={closeDeleteConfirm}
                  disabled={!!deletingId}
                  className="px-4 py-2 rounded-md bg-gray-600 text-white hover:bg-gray-500 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={!!deletingId}
                  className="px-4 py-2 rounded-md bg-red-600 text-white hover:bg-red-500 disabled:opacity-60 inline-flex items-center gap-2 ring-1 ring-red-400/30"
                >
                  <Trash2 size={16} /> {deletingId ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ===== Small chart components (no external deps) =====
function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-gray-300">
      {/* SVG swatch to avoid inline styles */}
      <svg width="12" height="12" aria-hidden>
        <rect x="0" y="0" width="12" height="12" rx="2" fill={color} />
      </svg>
      <span className="flex-1">{label}</span>
      <span className="text-white font-medium">{value}</span>
    </div>
  );
}

function Donut({ publicCount, privateCount, size = 120 }: { publicCount: number; privateCount: number; size?: number }) {
  const total = Math.max(1, publicCount + privateCount);
  const radius = size / 2 - 8;
  const circ = 2 * Math.PI * radius;
  const publicLen = (publicCount / total) * circ;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Public vs Private">
      <g transform={`translate(${size / 2}, ${size / 2})`}>
        {/* Base ring shows Private portion */}
        <circle r={radius} fill="none" stroke="#64748b" strokeWidth={12} />
        {/* Overlay Public arc only */}
        <circle
          r={radius}
          fill="none"
          stroke="#22c55e"
          strokeWidth={12}
          strokeDasharray={`${publicLen} ${circ}`}
          strokeDashoffset={circ * -0.25}
        />
        <text x="0" y="6" textAnchor="middle" className="fill-white" fontSize={14} fontWeight={600}>
          {Math.round((publicCount / total) * 100)}%
        </text>
      </g>
    </svg>
  );
}

function LineChart({ labels, values, max }: { labels: string[]; values: number[]; max: number }) {
  const w = 700; // will scale via CSS wrapper
  const h = 160;
  const pad = 24;
  const points = values.map((v, i) => {
    const x = pad + (i * (w - pad * 2)) / Math.max(1, values.length - 1);
    const y = h - pad - (v / Math.max(1, max)) * (h - pad * 2);
    return `${x},${y}`;
  });
  return (
    <div className="overflow-x-auto">
      <svg width={w} height={h} role="img" aria-label="Uploads over time" className="min-w-full">
        {/* Axis */}
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#475569" />
        <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="#475569" />
        {/* Grid */}
        {values.map((_, i) => {
          const x = pad + (i * (w - pad * 2)) / Math.max(1, values.length - 1);
          return <line key={i} x1={x} y1={pad} x2={x} y2={h - pad} stroke="#334155" opacity={0.2} />;
        })}
        {/* Line */}
        <polyline fill="none" stroke="#60a5fa" strokeWidth={2} points={points.join(" ")} />
        {/* Dots */}
        {values.map((v, i) => {
          const x = pad + (i * (w - pad * 2)) / Math.max(1, values.length - 1);
          const y = h - pad - (v / Math.max(1, max)) * (h - pad * 2);
          return <circle key={i} cx={x} cy={y} r={3} fill="#93c5fd" />;
        })}
        {/* Labels (sparse) */}
        {labels.map((lbl, i) => {
          if (i % 3 !== 0) return null;
          const x = pad + (i * (w - pad * 2)) / Math.max(1, values.length - 1);
          return (
            <text key={i} x={x} y={h - 6} textAnchor="middle" fontSize={10} className="fill-gray-300">
              {lbl}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

function BarList({ items, max, color = "#6366f1" }: { items: { label: string; value: number; hint?: string }[]; max: number; color?: string }) {
  return (
    <div className="space-y-3">
      {items.length === 0 && <div className="text-gray-400 text-sm">No data</div>}
      {items.map((it, idx) => {
        const pct = Math.min(100, (it.value / Math.max(1, max)) * 100);
        return (
          <div key={idx} className="">
            <div className="flex items-center justify-between mb-1">
              <div className="text-sm text-gray-200 truncate" title={it.label}>{it.label}</div>
              <div className="text-sm text-gray-300 ml-2 whitespace-nowrap" title={String(it.value)}>
                {it.hint ?? it.value}
              </div>
            </div>
            {/* SVG progress to avoid inline styles */}
            <svg width="100%" height="8" viewBox="0 0 100 8" aria-hidden>
              <rect x="0" y="0" width="100" height="8" rx="4" fill="#374151" />
              <rect x="0" y="0" width={pct} height="8" rx="4" fill={color} />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
