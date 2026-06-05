import { query, mutation } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { sendOtpSms } from "./auth/sms";

/**
 * Returns the currently authenticated user document.
 */
export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const viewerId = await getAuthUserId(ctx);
    if (viewerId === null) {
      return null;
    }
    const user = await ctx.db.get(viewerId);
    if (!user) return null;

    let imageSignedUrl = undefined;
    if (user.image) {
      try {
        imageSignedUrl = (await ctx.storage.getUrl(user.image)) || undefined;
      } catch (e) {
        imageSignedUrl = user.image;
      }
    }

    return {
      ...user,
      imageSignedUrl,
    };
  },
});

/**
 * Updates the cashier's first name, last name, and display name.
 */
export const updateName = mutation({
  args: {
    firstName: v.string(),
    lastName: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Unauthenticated");
    }
    await ctx.db.patch(userId, {
      firstName: args.firstName,
      lastName: args.lastName,
      name: `${args.firstName} ${args.lastName}`.trim(),
    });
  },
});

/**
 * Updates the cashier's detailed profile.
 */
export const updateProfile = mutation({
  args: {
    firstName: v.string(),
    lastName: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    image: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Unauthenticated");
    }
    await ctx.db.patch(userId, {
      firstName: args.firstName.trim(),
      lastName: args.lastName.trim(),
      name: `${args.firstName} ${args.lastName}`.trim(),
      email: args.email?.trim(),
      phone: args.phone?.trim(),
      image: args.image?.trim(),
    });
  },
});

/**
 * Initiates user's phone number change with two OTP codes sent via BulkSMS API
 */
export const requestPhoneChange = mutation({
  args: {
    newPhone: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("User profile not found");
    }

    if (!user.phone) {
      throw new Error("User does not have an active phone number to verify.");
    }

    // Generate two unique 6-digit verification codes
    const currentCode = Math.floor(100000 + Math.random() * 900000).toString();
    const newCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = Date.now() + 10 * 60 * 1000; // 10 minutes lifespan

    await ctx.db.patch(userId, {
      pendingPhone: args.newPhone.trim(),
      currentPhoneCode: currentCode,
      newPhoneCode: newCode,
      phoneVerificationExpires: expires,
    });

    // Send BulkSMS verification code to existing phone number
    await sendOtpSms(user.phone, currentCode);

    // Send BulkSMS verification code to new phone number
    await sendOtpSms(args.newPhone, newCode);

    return { success: true };
  },
});

/**
 * Verifies only the first OTP code (sent to current phone) before letting user continue
 */
export const verifyCurrentPhoneCode = mutation({
  args: {
    currentCode: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("User profile not found");
    }

    if (!user.phoneVerificationExpires || Date.now() > user.phoneVerificationExpires) {
      throw new Error("Verification codes have expired. Please start over.");
    }

    if (user.currentPhoneCode !== args.currentCode.trim()) {
      throw new Error("Incorrect code for your current phone number.");
    }

    return { success: true };
  },
});

/**
 * Confirms both BulkSMS OTP codes and updates user phone number
 */
export const verifyPhoneChange = mutation({
  args: {
    currentCode: v.string(),
    newCode: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("User profile not found");
    }

    if (!user.phoneVerificationExpires || Date.now() > user.phoneVerificationExpires) {
      throw new Error("Verification codes have expired. Please start over.");
    }

    if (user.currentPhoneCode !== args.currentCode.trim()) {
      throw new Error("Incorrect code for your current phone number.");
    }

    if (user.newPhoneCode !== args.newCode.trim()) {
      throw new Error("Incorrect code for your new phone number.");
    }

    if (!user.pendingPhone) {
      throw new Error("No pending phone number modification found.");
    }

    // Apply change and clear verification parameters
    await ctx.db.patch(userId, {
      phone: user.pendingPhone,
      pendingPhone: undefined,
      currentPhoneCode: undefined,
      newPhoneCode: undefined,
      phoneVerificationExpires: undefined,
    });

    return { success: true };
  },
});

/**
 * Updates the cashier's secure 4-digit POS PIN.
 */
export const updatePin = mutation({
  args: {
    pin: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Unauthenticated");
    }
    if (args.pin.length !== 4 || !/^\d+$/.test(args.pin)) {
      throw new Error("PIN must be exactly 4 digits");
    }
    await ctx.db.patch(userId, {
      pin: args.pin,
    });
  },
});

/**
 * Updates the user's last active organisation ID.
 */
export const updateLastActiveOrg = mutation({
  args: {
    organisationId: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Unauthenticated");
    }
    await ctx.db.patch(userId, {
      lastActiveOrganisationId: args.organisationId,
    });
  },
});

