/**
 * SMS utility module for sending verification codes via the BulkSMS API.
 */

export async function sendOtpSms(phoneNumber: string, otpCode: string): Promise<void> {
  const isDev =
    process.env.NODE_ENV === "development" ||
    process.env.SIMULATE_SMS === "true" ||
    process.env.CONVEX_DEPLOYMENT?.startsWith("dev:") ||
    !process.env.BULKSMS_TOKEN_ID ||
    !process.env.BULKSMS_TOKEN_SECRET;

  if (isDev) {
    console.log("\n--------------------------------------------------");
    console.log(`[DEV SMS SIMULATION]`);
    console.log(`To: ${phoneNumber}`);
    console.log(`Message: Your BMS-POS verification code is: ${otpCode}`);
    console.log("--------------------------------------------------\n");
    return;
  }

  const tokenId = process.env.BULKSMS_TOKEN_ID;
  const tokenSecret = process.env.BULKSMS_TOKEN_SECRET;

  if (!tokenId || !tokenSecret) {
    throw new Error("BULKSMS_TOKEN_ID or BULKSMS_TOKEN_SECRET is not configured in the Convex dashboard.");
  }

  // Basic auth credentials encoding using standard btoa
  const authString = `${tokenId}:${tokenSecret}`;
  const base64Auth = btoa(authString);

  console.log(`Initiating BulkSMS message dispatch to: ${phoneNumber}`);
  const response = await fetch("https://api.bulksms.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Basic ${base64Auth}`,
    },
    body: JSON.stringify({
      to: phoneNumber,
      body: `Your BMS-POS verification code is: ${otpCode}. Valid for 10 minutes.`,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error("BulkSMS API Response Error:", errText);
    throw new Error(`Failed to dispatch SMS via BulkSMS API: ${response.statusText} (${errText})`);
  }

  console.log(`BulkSMS verification code successfully sent to: ${phoneNumber}`);
}
