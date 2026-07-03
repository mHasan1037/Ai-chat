import bcrypt from "bcrypt";
import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getUsersCollection } from "../config/db.js";
import transporter from "../config/email.js";
import {
  normalizeEmail,
  PASSWORD_MIN_LENGTH,
  publicUser,
} from "../utils/helpers.js";
import {
  clearRefreshTokenCookieOptions,
  issueAccessToken,
  issueRefreshToken,
  refreshTokenCookieOptions,
  REFRESH_TOKEN_COOKIE_NAME,
  verifyToken,
  RESET_TOKEN_EXPIRY_MS
} from "../utils/tokens.js";

const issueAuthTokens = (res, user) => {
  const userId = user._id.toString();
  const accessToken = issueAccessToken(userId);
  const refreshToken = issueRefreshToken(userId);

  res.cookie(
    REFRESH_TOKEN_COOKIE_NAME,
    refreshToken,
    refreshTokenCookieOptions(),
  );

  return accessToken;
};

export const signup = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password || "";

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    if (password.length < PASSWORD_MIN_LENGTH) {
      return res
        .status(400)
        .json({
          error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
        });
    }

    const users = await getUsersCollection();
    const existingUser = await users.findOne({ email });

    if (existingUser) {
      return res
        .status(409)
        .json({ error: "An account with this email already exists" });
    }

    const now = new Date().toISOString();
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await users.insertOne({
      email,
      passwordHash,
      createdAt: now,
    });

    const user = {
      _id: result.insertedId,
      email,
      createdAt: now,
    };

    const accessToken = issueAuthTokens(res, user);

    return res.status(201).json({ user: publicUser(user), accessToken });
  } catch (error) {
    console.error("Signup error:", error);
    return res.status(500).json({ error: error.message });
  }
};

export const login = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password || "";

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const users = await getUsersCollection();
    const user = await users.findOne({ email });
    const passwordMatches = user
      ? await bcrypt.compare(password, user.passwordHash)
      : false;

    if (!user || !passwordMatches) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const accessToken = issueAuthTokens(res, user);

    return res.json({ user: publicUser(user), accessToken });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ error: error.message });
  }
};

export const logout = (_req, res) => {
  res.clearCookie(
    REFRESH_TOKEN_COOKIE_NAME,
    clearRefreshTokenCookieOptions(),
  );

  return res.json({ message: "Logged out" });
};

export const refresh = async (req, res) => {
  try {
    const token = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];

    if (!token) {
      return res.status(401).json({ error: "Refresh token required" });
    }

    const payload = verifyToken(token);

    if (payload.type !== "refresh" || !ObjectId.isValid(payload.userId)) {
      return res.status(401).json({ error: "Invalid refresh token" });
    }

    const accessToken = issueAccessToken(payload.userId);

    return res.json({ accessToken });
  } catch (_error) {
    return res.status(401).json({ error: "Invalid refresh token" });
  }
};

export const me = (req, res) => {
  return res.json({ user: req.user });
};

export const forgotPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);

    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    const users = await getUsersCollection();
    const user = await users.findOne({ email }, { projection: { name: 1, email: 1 } });

    if(user){
      const resetToken = crypto.randomBytes(32).toString("hex");
      const hashedToken = crypto.createHash("sha256").update(resetToken).digest("hex");

      await users.updateOne(
        { _id: user._id },
        {
          $set: {
            resetPasswordToken: hashedToken,
            resetPasswordExpires: new Date(Date.now() + RESET_TOKEN_EXPIRY_MS),
          },
        }
      );

       const resetLink = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;

     await transporter.sendMail({
      from: process.env.EMAIL_FROM,
      to: user.email,
      subject: "Password Reset Link",
      html: `<p>Hello ${user.name}, Please <a href="${resetLink}">click here</a> to reset your password.</p>`,
    });


    }

    return res.json({
      status: "success",
      message: "Password reset email sent. Please check your email.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    return res.status(500).json({ error: error.message });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;

    if(!token || !password) {
      return res.status(400).json({ error: "Token and new password are required" });
    };

    if (password.length < PASSWORD_MIN_LENGTH) {
      return res.status(400).json({ error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters` });
    };

    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");
    const users = await getUsersCollection();
    const user = await users.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: new Date() },
    });

    if (!user) {
      return res.status(400).json({ error: "Invalid or expired token" });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await users.updateOne(
      { _id: user._id },
      {
        $set: { passwordHash },
        $unset: { resetPasswordToken: "", resetPasswordExpires: "" },
      }
    );

    return res.json({ message: "Password reset successful" });
  } catch (error) {
    console.error("Reset password error:", error);
    return res.status(500). json({ error: "Something went wrong. Please try again." });
  }
}
