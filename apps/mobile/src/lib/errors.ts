import { ConvexError } from "convex/values";

/**
 * A central dictionary mapping system or technical error messages to clear,
 * action-oriented, customer-friendly copy. Developers can easily customize or
 * append new translation rules in this single place.
 */
export const FRIENDLY_ERROR_MAP: Record<string, string> = {
  // Authentication & Sessions
  "Unauthenticated": "Your session has expired. Please sign in again.",
  "User not found": "We couldn't find an account matching those details.",
  "Invalid credentials": "The email or password you entered is incorrect.",
  "Email already in use": "An account is already registered with this email address.",
  
  // OTP Verification Tokens & Codes (Convex Auth Specific)
  "TokenMismatch": "The verification code is incorrect. Please check the code and try again.",
  "TokenExpired": "The verification code has expired. Please request a new one.",
  "TooManyAttempts": "Too many failed attempts. Please wait a moment and try again.",
  "invalid_code": "The verification code is incorrect. Please try again.",
  "Incorrect verification code": "The verification code is incorrect. Please try again.",
  "token mismatch": "The verification code is incorrect. Please try again.",
  "invalid token": "The verification code is invalid. Please request a new one.",
  "code mismatch": "The verification code is incorrect. Please try again.",

  // Database / Tasks Sync
  "Task text cannot be empty": "Please type a description before adding your task.",
  "Database sync failed": "We couldn't sync your task with the server. Please check your internet connection.",
  "Failed to add task": "Unable to save this task right now. Please try again.",
  "Convex mutations not ready": "Server communication is loading. Please wait a moment.",
  
  // Input Validation & Phone Numbers
  "Phone number is required": "Please enter a phone number to proceed.",
  "Invalid phone number": "The phone number format is incorrect. Please check the digits.",
  "Invalid South African mobile number": "Please enter a valid 10-digit South African number starting with 0 (e.g., 071 234 5678).",
  
  // SMS Gateway / BulkSMS Error Handlers
  "The 'to' address cannot start with 0": "Invalid phone number. The number cannot start with a 0 after the country code.",
  "Failed to dispatch SMS": "We couldn't send the verification SMS. Please check your phone number and try again.",
  "BulkSMS": "Unable to send the verification code via our SMS gateway. Please try again.",
  "Bad Request": "The request is invalid. Please check your inputs and try again.",
  
  // Generic Server & Network errors
  "Failed to fetch": "Network connection lost. Please check your mobile data or Wi-Fi.",
  "Network request failed": "Unable to reach the server. Please check your internet connection.",
  "Internal server error": "Something went wrong on our end. We are working to fix it.",
};

/**
 * Sanitizes and translates error exceptions into human-friendly messages.
 * Catches standard JS Errors as well as custom ConvexError objects.
 */
export function getFriendlyErrorMessage(error: unknown): string {
  if (!error) return "An unexpected error occurred. Please try again.";

  let technicalMessage = "";

  // 1. Check if the error is a custom thrown ConvexError
  if (error instanceof ConvexError || (error && typeof error === "object" && "data" in error)) {
    const data = (error as any).data;
    if (typeof data === "string") {
      technicalMessage = data;
    } else if (data && typeof data === "object" && "message" in data) {
      technicalMessage = String(data.message);
    } else {
      technicalMessage = String(data);
    }
  } 
  // 2. Otherwise, check standard JS Errors
  else if (error instanceof Error) {
    technicalMessage = error.message;
  } 
  // 3. Fallback for primitive error strings
  else if (typeof error === "string") {
    technicalMessage = error;
  } else {
    technicalMessage = String(error);
  }

  // Strip Convex server wrapper noise: "[CONVEX A(auth:signIn)] [Request ID: ...] Server Error Uncaught Error:"
  let cleanMessage = technicalMessage;
  cleanMessage = cleanMessage.replace(/\[CONVEX [A-Z]\([^)]+\)\]/gi, "");
  cleanMessage = cleanMessage.replace(/\[Request ID: [a-f0-9]+\]/gi, "");
  cleanMessage = cleanMessage.replace(/Server Error/gi, "");
  cleanMessage = cleanMessage.replace(/Uncaught Error:/gi, "");
  cleanMessage = cleanMessage.replace(/^ConvexError:\s*/i, "");
  cleanMessage = cleanMessage.replace(/\s+/g, " ").trim();

  // Look for an exact match in the friendly dictionary
  if (FRIENDLY_ERROR_MAP[cleanMessage]) {
    return FRIENDLY_ERROR_MAP[cleanMessage];
  }

  // Fallback to partial keyword matching (e.g. check if error contains "fetch" or "network")
  for (const [key, friendlyValue] of Object.entries(FRIENDLY_ERROR_MAP)) {
    if (cleanMessage.toLowerCase().includes(key.toLowerCase())) {
      return friendlyValue;
    }
  }

  // Mask unknown technical details (e.g., database constraint exceptions, JSON error payloads, or network stacks)
  const isTechnical = 
    cleanMessage.includes("{") || 
    cleanMessage.includes("}") || 
    cleanMessage.includes("[") || 
    cleanMessage.includes("]") || 
    cleanMessage.includes(":") || 
    cleanMessage.includes("/") || 
    cleanMessage.toLowerCase().includes("uncaught") ||
    cleanMessage.toLowerCase().includes("error") ||
    cleanMessage.toLowerCase().includes("api") ||
    cleanMessage.toLowerCase().includes("sdk") ||
    cleanMessage.toLowerCase().includes("database") ||
    cleanMessage.toLowerCase().includes("server") ||
    cleanMessage.toLowerCase().includes("internal") ||
    cleanMessage.toLowerCase().includes("bad request") ||
    cleanMessage.toLowerCase().includes("http") ||
    cleanMessage.toLowerCase().includes("failed to fetch");

  if (isTechnical) {
    return "Something went wrong on our end. Please try again in a moment.";
  }

  // Fallback to the sanitized message if it is non-technical (e.g., custom validation errors)
  return cleanMessage || "A server communication issue occurred. Please try again.";
}
