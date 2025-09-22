"use client";

/**
 * React auth context for File Vault.
 *
 * Stores the current user and bearer token, persists the token in localStorage,
 * validates sessions on load and periodically, and exposes login/logout helpers.
 */

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { login, logout, validateSession, SessionValidationResponse } from '../utils/api';

interface User {
  id: number;
  email: string;
  isAdmin: boolean;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  validateSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const isAuthenticated = !!user && !!token;

  // Initialize auth state from localStorage
  useEffect(() => {
    const initializeAuth = async () => {
      const storedToken = localStorage.getItem('token');
      if (storedToken) {
        try {
          const sessionData = await validateSession(storedToken);
          if (sessionData.valid) {
            setToken(storedToken);
            setUser({
              id: sessionData.user_id,
              email: sessionData.email,
              isAdmin: sessionData.is_admin,
            });
          } else {
            // Token is invalid, remove it
            localStorage.removeItem('token');
          }
        } catch (error) {
          console.error('Session validation failed:', error);
          localStorage.removeItem('token');
        }
      }
      setIsLoading(false);
    };

    initializeAuth();
  }, []);

  // Auto-validate session periodically
  useEffect(() => {
    if (!token) return;

    const interval = setInterval(async () => {
      try {
        const sessionData = await validateSession(token);
        if (!sessionData.valid) {
          // Session expired, logout
          await handleLogout();
        }
      } catch (error) {
        console.error('Session validation failed:', error);
        await handleLogout();
      }
    }, 5 * 60 * 1000); // Check every 5 minutes

    return () => clearInterval(interval);
  }, [token]);

  const handleLogin = async (email: string, password: string): Promise<boolean> => {
    try {
      const response = await login(email, password);
      const sessionData = await validateSession(response.token);
      
      if (sessionData.valid) {
        setToken(response.token);
        setUser({
          id: sessionData.user_id,
          email: sessionData.email,
          isAdmin: sessionData.is_admin,
        });
        localStorage.setItem('token', response.token);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Login failed:', error);
      return false;
    }
  };

  const handleLogout = async (): Promise<void> => {
    try {
      if (token) {
        await logout(token);
      }
    } catch (error) {
      console.error('Logout request failed:', error);
    } finally {
      setUser(null);
      setToken(null);
      localStorage.removeItem('token');
    }
  };

  const handleValidateSession = async (): Promise<boolean> => {
    if (!token) return false;
    
    try {
      const sessionData = await validateSession(token);
      if (sessionData.valid) {
        setUser({
          id: sessionData.user_id,
          email: sessionData.email,
          isAdmin: sessionData.is_admin,
        });
        return true;
      } else {
        await handleLogout();
        return false;
      }
    } catch (error) {
      console.error('Session validation failed:', error);
      await handleLogout();
      return false;
    }
  };

  const value: AuthContextType = {
    user,
    token,
    isLoading,
    isAuthenticated,
    login: handleLogin,
    logout: handleLogout,
    validateSession: handleValidateSession,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
