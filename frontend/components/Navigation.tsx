"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../contexts/AuthContext';
import { LogOut, User, Shield, Menu, X } from 'lucide-react';

export const Navigation: React.FC = () => {
  const { user, logout, isAuthenticated } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setIsMobileMenuOpen(false);
  };

  // Always show navigation, but with different content for authenticated vs non-authenticated users

  return (
    <nav className="bg-gradient-to-r from-gray-900/90 to-gray-800/90 backdrop-blur-md border-b border-white/20 shadow-lg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Logo */}
          <Link
            href="/"
            className="text-white font-bold text-xl hover:text-indigo-300 transition-colors duration-200"
          >
            File Vault
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center space-x-8">
            {isAuthenticated ? (
              <>
                <div className="flex space-x-2">
                  <Link
                    href="/upload"
                    className="text-gray-300 hover:text-white hover:bg-white/10 transition-all duration-200 px-4 py-2 rounded-lg text-sm font-medium"
                  >
                    Upload
                  </Link>
                  <Link
                    href="/files"
                    className="text-gray-300 hover:text-white hover:bg-white/10 transition-all duration-200 px-4 py-2 rounded-lg text-sm font-medium"
                  >
                    My Files
                  </Link>
                  {user?.isAdmin && (
                    <Link
                      href="/admin"
                      className="text-gray-300 hover:text-white hover:bg-purple-500/20 transition-all duration-200 px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2"
                    >
                      <Shield size={16} />
                      Admin
                    </Link>
                  )}
                </div>
                
                <div className="flex items-center space-x-4">
                  <div className="flex items-center space-x-2 text-gray-300 bg-white/5 px-3 py-2 rounded-lg">
                    <User size={16} />
                    <span className="text-sm hidden lg:inline">{user?.email}</span>
                    {user?.isAdmin && (
                      <span className="bg-purple-500/30 text-purple-200 px-2 py-1 rounded-full text-xs font-medium">
                        Admin
                      </span>
                    )}
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex items-center space-x-2 text-gray-300 hover:text-white hover:bg-red-500/20 transition-all duration-200 px-4 py-2 rounded-lg text-sm font-medium"
                  >
                    <LogOut size={16} />
                    <span className="hidden sm:inline">Logout</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center space-x-4">
                <Link
                  href="/"
                  className="text-gray-300 hover:text-white hover:bg-white/10 transition-all duration-200 px-4 py-2 rounded-lg text-sm font-medium"
                >
                  Home
                </Link>
              </div>
            )}
          </div>

          {/* Mobile menu button */}
          <div className="md:hidden">
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="text-gray-300 hover:text-white hover:bg-white/10 transition-all duration-200 p-2 rounded-lg"
            >
              {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Menu */}
        {isMobileMenuOpen && (
          <div className="md:hidden border-t border-white/20 bg-gradient-to-b from-gray-800/50 to-gray-900/50">
            <div className="px-2 pt-2 pb-3 space-y-1">
              {isAuthenticated ? (
                <>
                  <Link
                    href="/upload"
                    className="block text-gray-300 hover:text-white hover:bg-white/10 transition-all duration-200 px-4 py-3 rounded-lg text-base font-medium"
                    onClick={() => setIsMobileMenuOpen(false)}
                  >
                    Upload
                  </Link>
                  <Link
                    href="/files"
                    className="block text-gray-300 hover:text-white hover:bg-white/10 transition-all duration-200 px-4 py-3 rounded-lg text-base font-medium"
                    onClick={() => setIsMobileMenuOpen(false)}
                  >
                    My Files
                  </Link>
                  {user?.isAdmin && (
                    <Link
                      href="/admin"
                      className="block text-gray-300 hover:text-white hover:bg-purple-500/20 transition-all duration-200 px-4 py-3 rounded-lg text-base font-medium"
                      onClick={() => setIsMobileMenuOpen(false)}
                    >
                      <div className="flex items-center gap-2">
                        <Shield size={16} />
                        Admin
                      </div>
                    </Link>
                  )}
                  <div className="border-t border-white/20 pt-3 mt-3">
                    <div className="flex items-center space-x-2 text-gray-300 bg-white/5 px-4 py-3 rounded-lg mx-2">
                      <User size={16} />
                      <span className="text-sm truncate">{user?.email}</span>
                      {user?.isAdmin && (
                        <span className="bg-purple-500/30 text-purple-200 px-2 py-1 rounded-full text-xs font-medium">
                          Admin
                        </span>
                      )}
                    </div>
                    <button
                      onClick={handleLogout}
                      className="w-full text-left flex items-center space-x-2 text-gray-300 hover:text-white hover:bg-red-500/20 transition-all duration-200 px-4 py-3 rounded-lg text-base font-medium mx-2"
                    >
                      <LogOut size={16} />
                      <span>Logout</span>
                    </button>
                  </div>
                </>
              ) : (
                <Link
                  href="/"
                  className="block text-gray-300 hover:text-white hover:bg-white/10 transition-all duration-200 px-4 py-3 rounded-lg text-base font-medium"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  Home
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
};
