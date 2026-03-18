// handlers/webauthn.js - FIXED WITH CLOUDFRONT SUPPORT
const db = require("../config/db");
const { success, error, validationError } = require("../utils/response");
const { withAuth } = require("../middleware/auth");
const { logAction } = require("../utils/auditLog");
const AWS = require("aws-sdk");

const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require("@simplewebauthn/server");

// Initialize Cognito
const cognito = new AWS.CognitoIdentityServiceProvider({
  region: process.env.REGION || "ap-southeast-1",
});

// WebAuthn configuration
const rpName = "EHR System";

// MULTI-ORIGIN SUPPORT - INCLUDING CLOUDFRONT
const getAllowedOrigins = () => {
  return [
    "http://localhost:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3000",
    "http://ehr-frontend-9266.s3-website-ap-southeast-1.amazonaws.com",
    "https://dhw8txhiqxqxh.cloudfront.net", // CLOUDFRONT ADDED
  ];
};

const getRpIdForOrigin = (origin) => {
  if (!origin) return "localhost";

  if (origin.includes("localhost") || origin.includes("127.0.0.1")) {
    return "localhost";
  }

  if (origin.includes("s3-website-ap-southeast-1.amazonaws.com")) {
    return "ehr-frontend-9266.s3-website-ap-southeast-1.amazonaws.com";
  }

  // CLOUDFRONT SUPPORT ADDED
  if (origin.includes("cloudfront.net")) {
    try {
      const url = new URL(origin);
      return url.hostname; // Returns: dhw8txhiqxqxh.cloudfront.net
    } catch (e) {
      console.error("Failed to parse CloudFront origin:", origin);
      return "localhost";
    }
  }

  // Default fallback
  return "localhost";
};

const getOriginFromEvent = (event) => {
  const origin =
    event.headers?.origin ||
    event.headers?.Origin ||
    event.headers?.referer ||
    event.headers?.Referer;

  if (origin) {
    // Extract clean origin from referer if needed
    try {
      const url = new URL(origin);
      return `${url.protocol}//${url.host}`;
    } catch (e) {
      return origin;
    }
  }

  return "http://localhost:3000"; // Default
};

const verifyOrigin = (origin) => {
  const allowedOrigins = getAllowedOrigins();

  // Check if origin is allowed
  const isAllowed = allowedOrigins.some((allowed) => {
    // Exact match
    if (origin === allowed) return true;

    // Check without protocol
    const originWithoutProtocol = origin.replace(/^https?:\/\//, "");
    const allowedWithoutProtocol = allowed.replace(/^https?:\/\//, "");
    return originWithoutProtocol === allowedWithoutProtocol;
  });

  console.log("Origin verification:", {
    receivedOrigin: origin,
    allowedOrigins: allowedOrigins,
    isAllowed: isAllowed,
  });

  return isAllowed;
};

const startRegistration = withAuth(async (event) => {
  try {
    const user = event.user;

    const userQuery = await db.query(
      "SELECT user_id, email, full_name FROM users WHERE cognito_sub = $1",
      [user.sub]
    );

    if (userQuery.rows.length === 0) {
      return error("User not found", 404);
    }

    const dbUser = userQuery.rows[0];

    const existingCreds = await db.query(
      "SELECT credential_id FROM webauthn_credentials WHERE user_id = $1 AND is_active = true",
      [dbUser.user_id]
    );

    const excludeCredentials = existingCreds.rows.map((row) => {
      return {
        id: Buffer.from(row.credential_id, "base64"),
        type: "public-key",
        transports: ["internal"], // Only internal transport
      };
    });

    const currentOrigin = getOriginFromEvent(event);
    const currentRpID = getRpIdForOrigin(currentOrigin);

    console.log("WebAuthn Registration Start:", {
      origin: currentOrigin,
      rpId: currentRpID,
      userId: dbUser.user_id,
      userEmail: dbUser.email,
    });

    if (!verifyOrigin(currentOrigin)) {
      console.error(" Origin not allowed:", currentOrigin);
      return error("Origin not allowed", 403);
    }

    const options = await generateRegistrationOptions({
      rpName: rpName,
      rpID: currentRpID,
      userID: dbUser.user_id,
      userName: dbUser.email,
      userDisplayName: dbUser.full_name,
      attestationType: "none",
      excludeCredentials: excludeCredentials,
      authenticatorSelection: {
        authenticatorAttachment: "platform", // Platform only
        requireResidentKey: false, // Not required
        residentKey: "discouraged", // KEY CHANGE HERE
        userVerification: "preferred",
      },
    });

    await db.query(
      `INSERT INTO webauthn_challenges (user_id, challenge, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '5 minutes')
       ON CONFLICT (user_id) 
       DO UPDATE SET challenge = $2, expires_at = NOW() + INTERVAL '5 minutes'`,
      [dbUser.user_id, options.challenge]
    );

    console.log("Registration options generated successfully");

    return success(options, "Registration options generated");
  } catch (err) {
    console.error(" Start registration error:", err);
    return error("Failed to start registration", 500, err.message);
  }
});

/**
 * POST /webauthn/register/finish
 * Complete biometric credential registration
 */
const finishRegistration = withAuth(async (event) => {
  try {
    const body = JSON.parse(event.body || "{}");
    const user = event.user;

    const userQuery = await db.query(
      "SELECT user_id FROM users WHERE cognito_sub = $1",
      [user.sub]
    );

    if (userQuery.rows.length === 0) {
      return error("User not found", 404);
    }

    const dbUser = userQuery.rows[0];

    const challengeQuery = await db.query(
      "SELECT challenge FROM webauthn_challenges WHERE user_id = $1 AND expires_at > NOW()",
      [dbUser.user_id]
    );

    if (challengeQuery.rows.length === 0) {
      return error("Challenge expired or not found", 400);
    }

    const expectedChallenge = challengeQuery.rows[0].challenge;

    // Get origin dynamically from request
    const currentOrigin = getOriginFromEvent(event);
    const currentRpID = getRpIdForOrigin(currentOrigin);

    console.log("WebAuthn Registration Finish:", {
      origin: currentOrigin,
      rpId: currentRpID,
      userId: dbUser.user_id,
    });

    // Verify origin is allowed
    if (!verifyOrigin(currentOrigin)) {
      console.error(" Origin not allowed:", currentOrigin);
      return error("Origin not allowed", 403);
    }

    const verification = await verifyRegistrationResponse({
      response: body,
      expectedChallenge: expectedChallenge,
      expectedOrigin: currentOrigin, // Dynamic origin
      expectedRPID: currentRpID, // Dynamic RP ID
    });

    if (!verification.verified) {
      console.error(" Registration verification failed");
      return error("Registration verification failed", 400);
    }

    const registrationInfo = verification.registrationInfo;

    // Store origin info with credential
    await db.query(
      `INSERT INTO webauthn_credentials (
        credential_id,
        user_id,
        public_key,
        counter,
        device_type,
        device_name,
        aaguid,
        credential_public_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        Buffer.from(registrationInfo.credentialID).toString("base64"),
        dbUser.user_id,
        Buffer.from(registrationInfo.credentialPublicKey).toString("base64"),
        registrationInfo.counter,
        body.deviceType || "biometric",
        body.deviceName || `Biometric Device (${currentRpID})`,
        Buffer.from(registrationInfo.aaguid).toString("hex"),
        Buffer.from(registrationInfo.credentialPublicKey).toString("base64"),
      ]
    );

    await db.query("DELETE FROM webauthn_challenges WHERE user_id = $1", [
      dbUser.user_id,
    ]);

    await logAction({
      userId: dbUser.user_id,
      userEmail: user.email,
      userRole: user.role,
      action: "WEBAUTHN_REGISTER",
      resourceType: "webauthn_credentials",
      ipAddress: event.requestContext?.http?.sourceIp || "unknown",
      userAgent: event.headers?.["user-agent"] || "unknown",
      status: "success",
    });

    console.log("Registration completed successfully");

    return success(
      { verified: true },
      "Biometric credential registered successfully"
    );
  } catch (err) {
    console.error(" Finish registration error:", err);
    return error("Failed to complete registration", 500, err.message);
  }
});

/**
 * POST /webauthn/auth/start
 * Start biometric authentication
 */
const startAuthentication = async (event) => {
  try {
    console.log("📥 WebAuthn auth start request");

    const body = JSON.parse(event.body || "{}");
    const username = body.username;

    if (!username) {
      console.error(" No username provided");
      return validationError({ username: "Username is required" });
    }

    console.log("🔍 Looking for user:", username);

    let userQuery;
    try {
      userQuery = await db.query(
        `SELECT u.user_id, u.email, u.full_name, u.role, u.cognito_sub, u.cognito_username
         FROM users u 
         WHERE u.email = $1
         LIMIT 1`,
        [username]
      );
    } catch (dbError) {
      console.error(" Database query error:", dbError.message);
      return error("Database error", 500, dbError.message);
    }

    if (userQuery.rows.length === 0) {
      console.error(" User not found:", username);
      return error("User not found", 404);
    }

    const user = userQuery.rows[0];
    console.log("User found:", user.user_id);

    const credsQuery = await db.query(
      "SELECT credential_id FROM webauthn_credentials WHERE user_id = $1 AND is_active = true",
      [user.user_id]
    );

    if (credsQuery.rows.length === 0) {
      console.error(" No biometric credentials for user");
      return error(
        "No biometric credentials found. Please register your biometric first.",
        404
      );
    }

    console.log("Found", credsQuery.rows.length, "credentials");

    const allowCredentials = credsQuery.rows.map((row) => {
      return {
        id: Buffer.from(row.credential_id, "base64"),
        type: "public-key",
        transports: ["internal", "hybrid"],
      };
    });

    // Get origin dynamically from request
    const currentOrigin = getOriginFromEvent(event);
    const currentRpID = getRpIdForOrigin(currentOrigin);

    console.log("WebAuthn Authentication Start:", {
      origin: currentOrigin,
      rpId: currentRpID,
      userId: user.user_id,
      username: username,
    });

    // Verify origin is allowed
    if (!verifyOrigin(currentOrigin)) {
      console.error(" Origin not allowed:", currentOrigin);
      return error("Origin not allowed", 403);
    }

    const options = await generateAuthenticationOptions({
      rpID: currentRpID, // Dynamic RP ID
      allowCredentials: allowCredentials,
      userVerification: "preferred",
    });

    await db.query(
      `INSERT INTO webauthn_challenges (user_id, challenge, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '5 minutes')
       ON CONFLICT (user_id) 
       DO UPDATE SET challenge = $2, expires_at = NOW() + INTERVAL '5 minutes'`,
      [user.user_id, options.challenge]
    );

    console.log("Challenge saved, returning options");

    return success(
      {
        ...options,
        userId: user.user_id,
        userEmail: user.email,
        userName: user.full_name,
        userRole: user.role,
        cognitoUsername: user.cognito_username,
      },
      "Authentication options generated"
    );
  } catch (err) {
    console.error(" Start authentication error:", err);
    console.error("Error stack:", err.stack);
    return error("Failed to start authentication", 500, err.message);
  }
};

/**
 * POST /webauthn/auth/finish
 * Complete biometric authentication
 */
const finishAuthentication = async (event) => {
  try {
    console.log("📥 WebAuthn auth finish request");

    const body = JSON.parse(event.body || "{}");
    const userId = body.userId;

    if (!userId) {
      return validationError({ userId: "User ID is required" });
    }

    const userQuery = await db.query(
      "SELECT user_id, email, full_name, role, cognito_sub, cognito_username FROM users WHERE user_id = $1",
      [userId]
    );

    if (userQuery.rows.length === 0) {
      return error("User not found", 404);
    }

    const user = userQuery.rows[0];

    const challengeQuery = await db.query(
      "SELECT challenge FROM webauthn_challenges WHERE user_id = $1 AND expires_at > NOW()",
      [userId]
    );

    if (challengeQuery.rows.length === 0) {
      return error("Challenge expired or not found", 400);
    }

    const expectedChallenge = challengeQuery.rows[0].challenge;

    const credentialId = Buffer.from(body.id, "base64").toString("base64");
    const credQuery = await db.query(
      "SELECT credential_id, public_key, counter FROM webauthn_credentials WHERE credential_id = $1 AND user_id = $2 AND is_active = true",
      [credentialId, userId]
    );

    if (credQuery.rows.length === 0) {
      return error("Credential not found", 404);
    }

    const credential = credQuery.rows[0];

    // Get origin dynamically from request
    const currentOrigin = getOriginFromEvent(event);
    const currentRpID = getRpIdForOrigin(currentOrigin);

    console.log("WebAuthn Authentication Finish:", {
      origin: currentOrigin,
      rpId: currentRpID,
      userId: userId,
      credentialId: credentialId.substring(0, 20) + "...",
    });

    // Verify origin is allowed
    if (!verifyOrigin(currentOrigin)) {
      console.error(" Origin not allowed:", currentOrigin);
      return error("Origin not allowed", 403);
    }

    const verification = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge: expectedChallenge,
      expectedOrigin: currentOrigin, // Dynamic origin
      expectedRPID: currentRpID, // Dynamic RP ID
      authenticator: {
        credentialID: Buffer.from(credential.credential_id, "base64"),
        credentialPublicKey: Buffer.from(credential.public_key, "base64"),
        counter: parseInt(credential.counter),
      },
    });

    if (!verification.verified) {
      await logAction({
        userId: user.user_id,
        userEmail: user.email,
        userRole: user.role,
        action: "WEBAUTHN_LOGIN",
        resourceType: "auth",
        ipAddress: event.requestContext?.http?.sourceIp || "unknown",
        userAgent: event.headers?.["user-agent"] || "unknown",
        status: "failed",
        errorMessage: "Biometric verification failed",
      });

      console.error(" Authentication verification failed");
      return error("Authentication verification failed", 401);
    }

    // Update credential counter
    await db.query(
      "UPDATE webauthn_credentials SET counter = $1, last_used_at = NOW() WHERE credential_id = $2",
      [verification.authenticationInfo.newCounter, credentialId]
    );

    await db.query("DELETE FROM webauthn_challenges WHERE user_id = $1", [
      userId,
    ]);

    await db.query("UPDATE users SET last_login = NOW() WHERE user_id = $1", [
      userId,
    ]);

    // Get Cognito tokens
    try {
      console.log("Getting Cognito user:", user.cognito_username);

      const cognitoUser = await cognito
        .adminGetUser({
          UserPoolId: process.env.USER_POOL_ID,
          Username: user.cognito_username,
        })
        .promise();

      const groups = await cognito
        .adminListGroupsForUser({
          UserPoolId: process.env.USER_POOL_ID,
          Username: user.cognito_username,
        })
        .promise();

      let userRole = "patient";
      if (groups.Groups.length > 0) {
        const rawGroupName = groups.Groups[0].GroupName;
        userRole = rawGroupName.toLowerCase().replace(/s$/, "");
      }

      const tempPassword =
        process.env.WEBAUTHN_BYPASS_PASSWORD || "WebAuthn@2025!";

      try {
        await cognito
          .adminSetUserPassword({
            UserPoolId: process.env.USER_POOL_ID,
            Username: user.cognito_username,
            Password: tempPassword,
            Permanent: true,
          })
          .promise();
      } catch (e) {
        console.log("Password already set, continuing...");
      }

      console.log("🔑 Initiating auth...");
      const authResult = await cognito
        .adminInitiateAuth({
          AuthFlow: "ADMIN_NO_SRP_AUTH",
          UserPoolId: process.env.USER_POOL_ID,
          ClientId: process.env.CLIENT_ID,
          AuthParameters: {
            USERNAME: user.cognito_username,
            PASSWORD: tempPassword,
          },
        })
        .promise();

      const tokens = authResult.AuthenticationResult;
      const attrs = {};
      cognitoUser.UserAttributes.forEach((a) => (attrs[a.Name] = a.Value));

      await logAction({
        userId: user.user_id,
        userEmail: user.email,
        userRole: user.role,
        action: "WEBAUTHN_LOGIN",
        resourceType: "auth",
        ipAddress: event.requestContext?.http?.sourceIp || "unknown",
        userAgent: event.headers?.["user-agent"] || "unknown",
        status: "success",
      });

      console.log("Tokens generated successfully");

      return success(
        {
          idToken: tokens.IdToken,
          accessToken: tokens.AccessToken,
          refreshToken: tokens.RefreshToken,
          expiresIn: tokens.ExpiresIn,
          user: {
            sub: attrs.sub,
            username: user.cognito_username,
            email: attrs.email,
            name: attrs.name,
            userId: user.user_id,
            user_id: user.user_id,
            full_name: user.full_name,
            role: userRole,
          },
        },
        "Biometric authentication successful"
      );
    } catch (cognitoError) {
      console.error(" Cognito token generation error:", cognitoError);
      return error(
        "Failed to generate authentication tokens",
        500,
        cognitoError.message
      );
    }
  } catch (err) {
    console.error(" Finish authentication error:", err);
    console.error("Error stack:", err.stack);
    return error("Failed to complete authentication", 500, err.message);
  }
};

/**
 * GET /webauthn/credentials
 * Get list of registered biometric credentials
 */
const getCredentials = withAuth(async (event) => {
  try {
    const user = event.user;

    const userQuery = await db.query(
      "SELECT user_id FROM users WHERE cognito_sub = $1",
      [user.sub]
    );

    if (userQuery.rows.length === 0) {
      return error("User not found", 404);
    }

    const dbUser = userQuery.rows[0];

    const credsQuery = await db.query(
      `SELECT 
        credential_id,
        device_type,
        device_name,
        last_used_at,
        created_at,
        is_active
       FROM webauthn_credentials 
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [dbUser.user_id]
    );

    return success(
      { credentials: credsQuery.rows },
      "Credentials retrieved successfully"
    );
  } catch (err) {
    console.error("Get credentials error:", err);
    return error("Failed to get credentials", 500, err.message);
  }
});

/**
 * DELETE /webauthn/credentials/{id}
 * Delete biometric credential
 */
const deleteCredential = withAuth(async (event) => {
  try {
    const credentialId = event.pathParameters?.id;
    const user = event.user;

    if (!credentialId) {
      return validationError({ id: "Credential ID is required" });
    }

    const userQuery = await db.query(
      "SELECT user_id FROM users WHERE cognito_sub = $1",
      [user.sub]
    );

    if (userQuery.rows.length === 0) {
      return error("User not found", 404);
    }

    const dbUser = userQuery.rows[0];

    const result = await db.query(
      "UPDATE webauthn_credentials SET is_active = false WHERE credential_id = $1 AND user_id = $2 RETURNING credential_id",
      [credentialId, dbUser.user_id]
    );

    if (result.rows.length === 0) {
      return error("Credential not found", 404);
    }

    await logAction({
      userId: dbUser.user_id,
      userEmail: user.email,
      userRole: user.role,
      action: "WEBAUTHN_DELETE",
      resourceType: "webauthn_credentials",
      resourceId: credentialId,
      ipAddress: event.requestContext?.http?.sourceIp || "unknown",
      userAgent: event.headers?.["user-agent"] || "unknown",
      status: "success",
    });

    return success(null, "Credential deleted successfully");
  } catch (err) {
    console.error("Delete credential error:", err);
    return error("Failed to delete credential", 500, err.message);
  }
});

module.exports = {
  startRegistration,
  finishRegistration,
  startAuthentication,
  finishAuthentication,
  getCredentials,
  deleteCredential,
};
