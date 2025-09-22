"use client";

import { useState } from "react";
import { signup } from "../utils/api";
import { useAuth } from "../contexts/AuthContext";
import Link from "next/link";
import { LogIn, UserPlus, Upload, Folder, Shield, ArrowRight } from "lucide-react";

export default function Home() {
  const { login, isAuthenticated } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isLogin, setIsLogin] = useState(true);

  const handleSignup = async () => {
    const res = await signup(email, password);
    if (res && res.ok) {
      setMessage("✅ Signup successful! Please login.");
      setIsLogin(true);
    } else {
      setMessage("❌ Signup failed.");
    }
  };

  const handleLogin = async () => {
    const success = await login(email, password);
    if (success) {
      setMessage("✅ Logged in successfully!");
    } else {
      setMessage("❌ Login failed. Please check your credentials.");
    }
  };

  // Redirect to files page if already authenticated
  if (isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-4xl bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-8 text-center">
          <h1 className="text-4xl font-bold text-white mb-4">Welcome to File Vault!</h1>
          <p className="text-gray-300 text-lg mb-8">You&apos;re already logged in. Choose what you&apos;d like to do:</p>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Link
              href="/upload"
              className="flex items-center justify-center gap-3 px-8 py-6 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition transform hover:scale-105"
            >
              <Upload size={24} />
              <div className="text-left">
                <div className="font-semibold text-lg">Upload Files</div>
                <div className="text-indigo-200 text-sm">Upload and organize your files</div>
              </div>
              <ArrowRight size={20} />
            </Link>
            
            <Link
              href="/files"
              className="flex items-center justify-center gap-3 px-8 py-6 bg-green-600 text-white rounded-xl hover:bg-green-700 transition transform hover:scale-105"
            >
              <Folder size={24} />
              <div className="text-left">
                <div className="font-semibold text-lg">Manage Files</div>
                <div className="text-green-200 text-sm">View, organize, and share files</div>
              </div>
              <ArrowRight size={20} />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-6xl">
        {/* Hero Section */}
        <div className="text-center mb-12">
          <h1 className="text-5xl md:text-6xl font-bold text-white mb-6">
            File Vault
          </h1>
          <p className="text-xl text-gray-300 mb-8 max-w-2xl mx-auto">
            Secure, efficient file storage with intelligent deduplication and sharing capabilities
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Login/Signup Form */}
          <div className="bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-8">
            <div className="text-center mb-8">
              <h2 className="text-2xl font-bold text-white mb-2">
                {isLogin ? "Welcome Back" : "Get Started"}
              </h2>
              <p className="text-gray-300">
                {isLogin ? "Sign in to your account" : "Create your account"}
              </p>
            </div>

            {message && (
              <div className="mb-6 p-4 rounded-lg bg-blue-500/20 text-blue-200 text-center">
                {message}
              </div>
            )}

            <div className="space-y-6">
              <div className="flex rounded-lg bg-white/5 p-1">
                <button
                  onClick={() => setIsLogin(true)}
                  className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition ${
                    isLogin
                      ? "bg-indigo-600 text-white"
                      : "text-gray-300 hover:text-white"
                  }`}
                >
                  Login
                </button>
                <button
                  onClick={() => setIsLogin(false)}
                  className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition ${
                    !isLogin
                      ? "bg-indigo-600 text-white"
                      : "text-gray-300 hover:text-white"
                  }`}
                >
                  Sign Up
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <input
                    type="email"
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <input
                    type="password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  onClick={isLogin ? handleLogin : handleSignup}
                  className="w-full px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition flex items-center justify-center gap-2"
                >
                  {isLogin ? (
                    <>
                      <LogIn size={20} />
                      Sign In
                    </>
                  ) : (
                    <>
                      <UserPlus size={20} />
                      Create Account
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Features */}
          <div className="space-y-6">
            <div className="bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-8">
              <h3 className="text-xl font-bold text-white mb-6">Features</h3>
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-indigo-500/20 rounded-lg flex items-center justify-center flex-shrink-0 mt-1">
                    <Upload size={16} className="text-indigo-400" />
                  </div>
                  <div>
                    <div className="text-white font-medium">Smart Upload</div>
                    <div className="text-gray-300 text-sm">Upload files with automatic deduplication and organization</div>
                  </div>
                </div>
                
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-green-500/20 rounded-lg flex items-center justify-center flex-shrink-0 mt-1">
                    <Folder size={16} className="text-green-400" />
                  </div>
                  <div>
                    <div className="text-white font-medium">File Management</div>
                    <div className="text-gray-300 text-sm">Organize files in folders with tags and search capabilities</div>
                  </div>
                </div>
                
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-purple-500/20 rounded-lg flex items-center justify-center flex-shrink-0 mt-1">
                    <Shield size={16} className="text-purple-400" />
                  </div>
                  <div>
                    <div className="text-white font-medium">Secure Sharing</div>
                    <div className="text-gray-300 text-sm">Share files privately or make them public with granular controls</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-md rounded-2xl shadow-xl p-8">
              <h3 className="text-xl font-bold text-white mb-4">Why File Vault?</h3>
              <ul className="space-y-2 text-gray-300">
                <li className="flex items-center gap-2">
                  <span className="text-green-400">✓</span>
                  Intelligent deduplication saves storage space
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-green-400">✓</span>
                  Advanced search and filtering
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-green-400">✓</span>
                  Secure file sharing options
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-green-400">✓</span>
                  Admin panel for user management
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}