import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi, walletApi, refreshAccessToken } from '../lib/api';
import { tokenManager } from '../lib/tokenManager';
import { connectSocket, disconnectSocket } from '../lib/socket';

export interface User {
  id: string;
  email: string;
  username: string;
  firstName?: string;
  lastName?: string;
  avatar?: string;
  role: string;
  isEmailVerified: boolean;
  createdAt: string;
}

// Multi-currency wallet balances
export interface WalletBalances {
  USD: number;
  EUR: number;
  GBP: number;
  CAD: number;
  AUD: number;
  PHP: number;
  INR: number;
  THB: number;
  CNY: number;
  JPY: number;
  MAD: number;
  USDC: number;
  USDT: number;
  BTC: number;
  ETH: number;
  SOL: number;
  DOGE: number;
}

export type Currency = keyof WalletBalances;

export interface Wallet {
  balances: WalletBalances;
  primaryCurrency: Currency;
  lifetimeStats: {
    deposited: number;
    withdrawn: number;
    wagered: number;
    won: number;
    bonuses: number;
  };
}

interface AuthContextType {
  user: User | null;
  wallet: Wallet | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshWallet: () => Promise<void>;
}

interface RegisterData {
  email: string;
  username: string;
  password: string;
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  countryCode?: string;
  referralCode?: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const response = await authApi.getProfile();
      setUser(response.data);
    } catch (error) {
      setUser(null);
    }
  }, []);

  const refreshWallet = useCallback(async () => {
    try {
      const response = await walletApi.getBalance();
      setWallet(response.data);
    } catch (error) {
      setWallet(null);
    }
  }, []);

  // Check for existing session on mount
  useEffect(() => {
    const initAuth = async () => {
      // Check if we have a session (refresh token exists)
      if (tokenManager.hasSession()) {
        try {
          // Proactively refresh access token before making API calls
          // This prevents the 401 → interceptor → refresh race condition
          const refreshed = await refreshAccessToken();
          if (refreshed) {
            await refreshUser();
            await refreshWallet();
            // Connect WebSocket and listen for real-time balance updates
            const token = tokenManager.getAccessToken();
            if (token) {
              const sock = connectSocket(token);
              sock.on('wallet:balance_updated', refreshWallet);
            }
          } else {
            // Refresh failed - session is expired
            tokenManager.clearTokens();
          }
        } catch {
          tokenManager.clearTokens();
        }
      }
      setIsLoading(false);
    };

    initAuth();
  }, [refreshUser, refreshWallet]);

  const login = async (email: string, password: string, rememberMe: boolean = false) => {
    const response = await authApi.login({ email, password });
    const { accessToken, refreshToken } = response.data;

    tokenManager.setRememberMe(rememberMe);
    tokenManager.setTokens(accessToken, refreshToken);

    // Fetch user profile since login API only returns tokens
    await refreshUser();

    // Fetch wallet separately - don't let wallet failure block login
    try {
      await refreshWallet();
    } catch {
      // Wallet fetch failed but user is logged in; wallet will retry on next access
    }

    // Connect WebSocket and listen for real-time balance updates
    const sock = connectSocket(accessToken);
    sock.on('wallet:balance_updated', refreshWallet);
  };

  const register = async (data: RegisterData) => {
    const response = await authApi.register(data);
    const { accessToken, refreshToken } = response.data;

    tokenManager.setTokens(accessToken, refreshToken);

    // Fetch user profile since register API only returns tokens
    await refreshUser();

    try {
      await refreshWallet();
    } catch {
      // Wallet fetch failed but registration succeeded
    }

    // Connect WebSocket and listen for real-time balance updates
    const sock = connectSocket(accessToken);
    sock.on('wallet:balance_updated', refreshWallet);
  };

  const logout = async () => {
    // Clear local state first for instant UI feedback
    tokenManager.clearTokens();
    setUser(null);
    setWallet(null);
    disconnectSocket();
    try {
      await authApi.logout();
    } catch {
      // Server logout failed but local session is already cleared
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        wallet,
        isAuthenticated: !!user,
        isLoading,
        login,
        register,
        logout,
        refreshUser,
        refreshWallet,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
