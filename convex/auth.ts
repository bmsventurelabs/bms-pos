import { convexAuth } from "@convex-dev/auth/server";
import { Phone } from "@convex-dev/auth/providers/Phone";
import { sendOtpSms } from "./auth/sms";

export const { auth, signIn, signOut, store } = convexAuth({
  providers: [
    Phone({
      async generateVerificationToken() {
        // Generate a secure 6-digit numeric OTP code using cryptographically sound random values
        const digits = "0123456789";
        let otp = "";
        const randomValues = new Uint32Array(6);
        crypto.getRandomValues(randomValues);
        for (let i = 0; i < 6; i++) {
          otp += digits[randomValues[i] % 10];
        }
        return otp;
      },
      async sendVerificationRequest({ identifier, token }) {
        await sendOtpSms(identifier, token);
      },
    }),
  ],
});
