// src/Login.js - REDESIGNED UI (No unnecessary icons)
import React, { useState, useEffect } from "react";
import axios from "axios";
import { API_BASE_URL, getWebAuthnConfig } from "./aws-config";
import ChangePasswordForm from "./components/ChangePasswordForm";
import MFAVerification from "./components/MFAVerification";
import {
  startAuthentication,
  browserSupportsWebAuthn,
} from "@simplewebauthn/browser";
import loginBg from "./img/login.jpg";

function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Biometric support
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [showBiometricOption, setShowBiometricOption] = useState(false);

  // Change Password Flow
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [changePasswordSession, setChangePasswordSession] = useState(null);

  // MFA Flow
  const [showMFA, setShowMFA] = useState(false);
  const [mfaUserId, setMfaUserId] = useState(null);
  const [mfaUserEmail, setMfaUserEmail] = useState(null);
  const [pendingUserData, setPendingUserData] = useState(null);

  // Check biometric support on mount
  useEffect(() => {
    const checkBiometric = async () => {
      const supported = await browserSupportsWebAuthn();
      setBiometricSupported(supported);

      const config = getWebAuthnConfig();
      console.log("🔐 WebAuthn Environment:", {
        supported: supported,
        currentOrigin: window.location.origin,
        expectedRpId: config.rpId,
        expectedOrigin: config.origin,
      });
    };
    checkBiometric();
  }, []);

  // ===== PASSWORD LOGIN =====
  const handlePasswordLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const response = await axios.post(`${API_BASE_URL}/auth/login`, {
        username,
        password,
      });

      if (response.data.success) {
        const data = response.data.data;

        // CHECK 1: Password change required
        if (data.challengeName === "NEW_PASSWORD_REQUIRED") {
          setChangePasswordSession(data.session);
          setShowChangePassword(true);
          setSuccess("Please set a new password");
          setLoading(false);
          return;
        }

        // CHECK 2: MFA required
        const mfaRequiredRoles = ["doctor", "nurse", "receptionist", "admin"];
        const userRole = data.user.role;

        if (mfaRequiredRoles.includes(userRole)) {
          setPendingUserData(data);
          const userIdForMFA =
            data.user.user_id || data.user.userId || data.user.sub;
          setMfaUserId(userIdForMFA);
          setMfaUserEmail(data.user.email);
          console.log("🔐 MFA required for user:", userIdForMFA, userRole);
          setShowMFA(true);
          setSuccess("Verification required");
          setLoading(false);
          return;
        }

        // No MFA - Complete login
        completeLogin(data);
      }
    } catch (err) {
      console.error("❌ Login error:", err);
      setError(
        err.response?.data?.message ||
          err.response?.data?.details ||
          "Login failed. Please try again."
      );
      setLoading(false);
    }
  };

  // ===== BIOMETRIC LOGIN =====
  const handleBiometricLogin = async () => {
    if (!username.trim()) {
      setError("Please enter your username first");
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      console.log("🔐 Starting biometric authentication for:", username);

      const webauthnConfig = getWebAuthnConfig();
      console.log("🔐 WebAuthn Client Config:", {
        origin: webauthnConfig.origin,
        rpId: webauthnConfig.rpId,
        browserOrigin: window.location.origin,
      });

      // Step 1: Get authentication options from server
      console.log(
        "📤 Requesting auth options from:",
        `${API_BASE_URL}/webauthn/auth/start`
      );

      const optionsResponse = await axios.post(
        `${API_BASE_URL}/webauthn/auth/start`,
        { username }
      );

      if (!optionsResponse.data.success) {
        throw new Error(optionsResponse.data.message);
      }

      const options = optionsResponse.data.data;
      console.log("✅ Got authentication options:", {
        challenge: options.challenge?.substring(0, 20) + "...",
        allowCredentials: options.allowCredentials?.length,
        rpId: options.rpId,
        userId: options.userId,
      });

      // Step 2: Prompt user for biometric
      setSuccess("Please use your fingerprint or face...");

      console.log("👆 Prompting for biometric authentication...");
      const authResponse = await startAuthentication(options);
      console.log("✅ Got biometric response:", {
        id: authResponse.id?.substring(0, 20) + "...",
        type: authResponse.type,
      });

      // Step 3: Verify with server
      console.log("📤 Verifying biometric with server...");

      const verifyResponse = await axios.post(
        `${API_BASE_URL}/webauthn/auth/finish`,
        {
          ...authResponse,
          userId: options.userId,
        }
      );

      if (!verifyResponse.data.success) {
        throw new Error(verifyResponse.data.message);
      }

      const data = verifyResponse.data.data;
      console.log("✅ Biometric verification successful");

      setSuccess("Biometric authentication successful! Logging in...");

      // Store tokens if available
      if (data.idToken) {
        localStorage.setItem("idToken", data.idToken);
        localStorage.setItem("accessToken", data.accessToken);
        if (data.refreshToken) {
          localStorage.setItem("refreshToken", data.refreshToken);
        }
      }

      // Store user info
      localStorage.setItem("user", JSON.stringify(data.user));

      // Redirect by role
      setTimeout(() => {
        redirectByRole(data.user.role);
      }, 1000);
    } catch (err) {
      console.error("❌ Biometric login error:", err);
      console.error("Error details:", {
        name: err.name,
        message: err.message,
        code: err.code,
        response: err.response?.data,
      });

      if (err.name === "NotAllowedError") {
        setError("Biometric authentication cancelled");
      } else if (err.message?.includes("No biometric credentials")) {
        setError(
          "No biometric credentials found. Please register your fingerprint first."
        );
      } else if (err.message?.includes("User not found")) {
        setError("User not found. Please check your username.");
      } else if (err.message?.includes("Origin not allowed")) {
        setError(
          "Origin validation failed. This may be a configuration issue. Please contact support."
        );
        console.error("🔴 ORIGIN MISMATCH - Check backend configuration!");
      } else {
        setError(
          err.response?.data?.message ||
            err.message ||
            "Biometric authentication failed"
        );
      }
      setLoading(false);
    }
  };

  const handleMFASuccess = () => {
    console.log("✅ MFA verified successfully");
    if (pendingUserData) {
      completeLogin(pendingUserData);
    }
  };

  const completeLogin = (data) => {
    setSuccess("Login successful!");
    console.log("👤 User data:", data);

    localStorage.setItem("idToken", data.idToken);
    localStorage.setItem("accessToken", data.accessToken);
    localStorage.setItem("user", JSON.stringify(data.user));

    setTimeout(() => {
      redirectByRole(data.user.role);
    }, 1500);
  };

  const redirectByRole = (role) => {
    switch (role) {
      case "doctor":
        window.location.href = "/doctor";
        break;
      case "receptionist":
        window.location.href = "/receptionist";
        break;
      case "admin":
        window.location.href = "/admin";
        break;
      case "patient":
        window.location.href = "/patient";
        break;
      case "nurse":
        window.location.href = "/nurse";
        break;
      default:
        alert(`Welcome! No dashboard for role: ${role}`);
    }
  };

  const handlePasswordChangeSuccess = (user) => {
    setSuccess("Password changed successfully!");

    const mfaRequiredRoles = ["doctor", "nurse", "receptionist", "admin"];

    if (mfaRequiredRoles.includes(user.role)) {
      setPendingUserData({ user });
      setMfaUserId(user.userId);
      setMfaUserEmail(user.email);
      setShowChangePassword(false);
      setShowMFA(true);
      return;
    }

    setTimeout(() => {
      redirectByRole(user.role);
    }, 1500);
  };

  // RENDER: MFA Verification Screen
  if (showMFA) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4 relative"
        style={{
          backgroundImage: `url(${loginBg})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-blue-900/60 via-purple-900/60 to-indigo-900/60 backdrop-blur-sm"></div>
        <div className="relative z-10">
          <MFAVerification
            userId={mfaUserId}
            userEmail={mfaUserEmail}
            onSuccess={handleMFASuccess}
            onCancel={() => {
              setShowMFA(false);
              setPendingUserData(null);
              setMfaUserId(null);
              setMfaUserEmail(null);
            }}
          />
        </div>
      </div>
    );
  }

  // RENDER: Change Password Screen
  if (showChangePassword) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4 relative"
        style={{
          backgroundImage: `url(${loginBg})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-orange-900/60 to-red-900/60 backdrop-blur-sm"></div>
        <div className="relative z-10">
          <ChangePasswordForm
            username={username}
            session={changePasswordSession}
            onSuccess={handlePasswordChangeSuccess}
          />
        </div>
      </div>
    );
  }

  // RENDER: Login Form
  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 relative"
      style={{
        backgroundImage: `url(${loginBg})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      {/* Overlay with animated gradient */}
      <div className="absolute inset-0 bg-gradient-to-br from-blue-600/30 via-purple-600/30 to-pink-600/30 backdrop-blur-[2px]"></div>

      {/* Animated particles effect */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute w-96 h-96 bg-blue-500/10 rounded-full blur-3xl -top-48 -left-48 animate-pulse"></div>
        <div
          className="absolute w-96 h-96 bg-purple-500/10 rounded-full blur-3xl -bottom-48 -right-48 animate-pulse"
          style={{ animationDelay: "1s" }}
        ></div>
      </div>

      {/* Login Card */}
      <div className="bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl w-full max-w-md relative z-10 overflow-hidden border border-white/20">
        {/* Decorative top bar */}
        <div className="h-2 bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600"></div>

        <div className="p-10">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-24 h-24 mb-6 rounded-2xl overflow-hidden shadow-xl transform hover:scale-105 transition-transform duration-300 bg-white">
              <img
                src={require("./img/anh2.jpg")}
                alt="EHR Logo"
                className="w-full h-full object-cover"
              />
            </div>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 bg-clip-text text-transparent mb-3">
              EHR System
            </h1>
            <p className="text-gray-600 text-lg font-medium">
              Electronic Health Records
            </p>
          </div>

          {/* Login Form */}
          <form onSubmit={handlePasswordLogin} className="space-y-5">
            {/* Username Input */}
            <div className="relative">
              <label className="block text-sm font-semibold text-gray-700 mb-2 ml-1">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-5 py-3.5 bg-gray-50 border-2 border-gray-200 rounded-xl focus:ring-4 focus:ring-purple-500/20 focus:border-purple-500 transition-all duration-300 outline-none text-gray-800 placeholder-gray-400"
                placeholder="Enter your username"
                required
              />
            </div>

            {/* Password Input */}
            {!showBiometricOption && (
              <div className="relative">
                <label className="block text-sm font-semibold text-gray-700 mb-2 ml-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-5 py-3.5 bg-gray-50 border-2 border-gray-200 rounded-xl focus:ring-4 focus:ring-purple-500/20 focus:border-purple-500 transition-all duration-300 outline-none text-gray-800 placeholder-gray-400 pr-12"
                    placeholder="Enter your password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    {showPassword ? (
                      <svg
                        className="w-5 h-5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                        />
                      </svg>
                    ) : (
                      <svg
                        className="w-5 h-5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                        />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="bg-gradient-to-r from-red-50 to-pink-50 border-l-4 border-red-500 px-5 py-4 rounded-xl animate-shake">
                <p className="text-red-700 text-sm font-medium">{error}</p>
              </div>
            )}

            {/* Success Message */}
            {success && (
              <div className="bg-gradient-to-r from-green-50 to-emerald-50 border-l-4 border-green-500 px-5 py-4 rounded-xl animate-slideIn">
                <p className="text-green-700 text-sm font-medium">{success}</p>
              </div>
            )}

            {/* Submit Button - Password */}
            {!showBiometricOption && (
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 hover:from-blue-700 hover:via-purple-700 hover:to-pink-700 text-white font-bold py-4 px-6 rounded-xl transition-all duration-300 disabled:from-gray-400 disabled:to-gray-500 disabled:cursor-not-allowed shadow-lg hover:shadow-2xl transform hover:-translate-y-0.5 active:translate-y-0"
              >
                {loading ? (
                  <span className="flex items-center justify-center">
                    <svg
                      className="animate-spin h-5 w-5 mr-3"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                        fill="none"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      ></path>
                    </svg>
                    Logging in...
                  </span>
                ) : (
                  "Login with Password"
                )}
              </button>
            )}

            {/* Divider with OR */}
            {biometricSupported && (
              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t-2 border-gray-200"></div>
                </div>
                <div className="relative flex justify-center">
                  <span className="px-4 bg-white text-sm font-semibold text-gray-500">
                    OR
                  </span>
                </div>
              </div>
            )}

            {/* Biometric Login Button */}
            {biometricSupported && (
              <button
                type="button"
                onClick={handleBiometricLogin}
                disabled={loading || !username.trim()}
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold py-4 px-6 rounded-xl transition-all duration-300 disabled:from-gray-400 disabled:to-gray-500 disabled:cursor-not-allowed shadow-lg hover:shadow-2xl flex items-center justify-center gap-3 transform hover:-translate-y-0.5 active:translate-y-0 group"
              >
                <svg
                  className="w-6 h-6 group-hover:scale-110 transition-transform"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3m-2.118 6.844A21.88 21.88 0 0015.171 17m3.839 1.132c.645-2.266.99-4.659.99-7.132A8 8 0 008 4.07M3 15.364c.64-1.319 1-2.8 1-4.364 0-1.457.39-2.823 1.07-4"
                  />
                </svg>
                <span>
                  {loading ? "Authenticating..." : "Login with Biometric"}
                </span>
              </button>
            )}

            {/* Biometric Helper Text */}
            {biometricSupported && !username.trim() && (
              <p className="text-xs text-center text-gray-500 mt-2 animate-pulse">
                Enter your username first to use biometric login
              </p>
            )}
          </form>

          {/* Biometric Status Badge */}
          {biometricSupported && (
            <div className="mt-6 flex justify-center">
              <div className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-green-50 to-emerald-50 rounded-full border border-green-200">
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                <span className="text-xs font-semibold text-green-700">
                  Biometric Ready
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Decorative bottom element */}
        <div className="h-1 bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600"></div>
      </div>

      {/* Custom CSS for animations */}
      <style jsx>{`
        @keyframes shake {
          0%,
          100% {
            transform: translateX(0);
          }
          25% {
            transform: translateX(-10px);
          }
          75% {
            transform: translateX(10px);
          }
        }

        @keyframes slideIn {
          from {
            opacity: 0;
            transform: translateY(-10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .animate-shake {
          animation: shake 0.5s ease-in-out;
        }

        .animate-slideIn {
          animation: slideIn 0.3s ease-out;
        }
      `}</style>
    </div>
  );
}

export default Login;
