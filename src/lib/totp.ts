import QRCode from "qrcode";
import * as OTPAuth from "otpauth";
import { decrypt } from "./crypto";

const TOTP_WINDOW = 1;

/** QR code and text secret for the 2FA setup screen. Server-only: it decrypts the stored seed. */
export async function twoFactorQr(email: string, sealedSecret: string): Promise<{ readonly qr: string; readonly secret: string }> {
  const secret = decrypt(sealedSecret);
  const totp = new OTPAuth.TOTP({ issuer: "ScanLantern", label: email, secret: OTPAuth.Secret.fromBase32(secret) });
  return { qr: await QRCode.toDataURL(totp.toString()), secret };
}

export function codeMatches(sealedSecret: string, code: string): boolean {
  const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(decrypt(sealedSecret)) });
  return totp.validate({ token: code.replaceAll(" ", ""), window: TOTP_WINDOW }) !== null;
}
