// src/aws-config.js - FULL CODE WITH MULTI-ORIGIN SUPPORT
export const API_BASE_URL =
  process.env.REACT_APP_API_URL ||
  "https://0lxxigdzgk.execute-api.ap-southeast-1.amazonaws.com";

//  WebAuthn Configuration - Dynamic based on current origin
// Support both localhost development and S3 production deployment
export const getWebAuthnConfig = () => {
  if (typeof window === "undefined") {
    // Server-side fallback
    return {
      rpId: "localhost",
      origin: "http://localhost:3000",
    };
  }

  const currentOrigin = window.location.origin;
  let rpId = "localhost";

  console.log(" WebAuthn Config Detection:", {
    currentOrigin: currentOrigin,
    hostname: window.location.hostname,
  });

  // Determine RP ID based on current origin
  if (currentOrigin.includes("s3-website")) {
    rpId = "ehr-frontend-9266.s3-website-ap-southeast-1.amazonaws.com";
    console.log(" Detected S3 deployment, using S3 RP ID");
  } else if (
    currentOrigin.includes("localhost") ||
    currentOrigin.includes("127.0.0.1")
  ) {
    rpId = "localhost";
    console.log(" Detected localhost, using localhost RP ID");
  } else {
    // CloudFront or custom domain
    rpId = window.location.hostname;
    console.log(" Using hostname as RP ID:", rpId);
  }

  const config = {
    rpId: rpId,
    origin: currentOrigin,
  };

  console.log(" Final WebAuthn Config:", config);

  return config;
};

// For convenience, export a static config (mainly for reference)
export const WEBAUTHN_CONFIG = {
  rpId: "localhost", // Will be overridden by getWebAuthnConfig()
  origin: "http://localhost:3000", // Will be overridden by getWebAuthnConfig()
};

export const cognitoConfig = {
  region: "ap-southeast-1",
  userPoolId: "ap-southeast-1_KAphl41fW",
  userPoolWebClientId: "56ikumm3gld5ln6utag70vf781",
};

export const USER_ROLES = {
  ADMIN: "admin",
  DOCTOR: "doctor",
  NURSE: "nurse",
  RECEPTIONIST: "receptionist",
  PATIENT: "patient",
};
