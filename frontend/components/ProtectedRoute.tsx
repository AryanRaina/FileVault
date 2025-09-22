"use client";

import React, { ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import Link from 'next/link';

interface ProtectedRouteProps {
  children: ReactNode;
  requireAdmin?: boolean;
  fallback?: ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ 
  children, 
  requireAdmin = false,
  fallback 
}) => {
  const { isAuthenticated, user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-900 to-gray-800 px-4">
        <div className="text-white text-base sm:text-lg">Loading...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return fallback || (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-900 to-gray-800 px-4">
        <div className="bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-6 sm:p-8 text-center w-full max-w-md">
          <h1 className="text-xl sm:text-2xl font-bold text-white mb-4">Authentication Required</h1>
          <p className="text-gray-300 mb-6 text-sm sm:text-base">Please log in to access this page.</p>
          <Link
            href="/"
            className="inline-block px-6 py-3 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition text-sm sm:text-base"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  if (requireAdmin && !user?.isAdmin) {
    return fallback || (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-900 to-gray-800 px-4">
        <div className="bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-6 sm:p-8 text-center w-full max-w-md">
          <h1 className="text-xl sm:text-2xl font-bold text-white mb-4">Admin Access Required</h1>
          <p className="text-gray-300 mb-6 text-sm sm:text-base">You need administrator privileges to access this page.</p>
          <Link
            href="/files"
            className="inline-block px-6 py-3 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition text-sm sm:text-base"
          >
            Go to Files
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
