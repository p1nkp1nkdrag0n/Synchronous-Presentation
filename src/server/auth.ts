import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import type { AppDb } from "./db.js";

const COOKIE_NAME = "presenter";
const ITERATIONS = 180000;
const KEY_LENGTH = 32;
const DIGEST = "sha256";

export function hashPin(pin: string, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto
    .pbkdf2Sync(pin, salt, ITERATIONS, KEY_LENGTH, DIGEST)
    .toString("hex");
  return { salt, hash };
}

export function verifyPin(pin: string, salt: string, expectedHash: string): boolean {
  const actual = crypto.pbkdf2Sync(pin, salt, ITERATIONS, KEY_LENGTH, DIGEST);
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function setPresenterCookie(res: Response): void {
  res.cookie(COOKIE_NAME, "1", {
    httpOnly: true,
    signed: true,
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 24 * 7
  });
}

export function clearPresenterCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME);
}

export function isPresenterRequest(req: Request): boolean {
  return req.signedCookies?.[COOKIE_NAME] === "1";
}

export function requirePresenter(req: Request, res: Response, next: NextFunction): void {
  if (!isPresenterRequest(req)) {
    res.status(403).json({ error: "需要主持人权限" });
    return;
  }
  next();
}

export function setPresenterPin(db: AppDb, pin: string): void {
  if (pin.trim().length < 4) {
    throw new Error("PIN 至少需要 4 位");
  }
  const { salt, hash } = hashPin(pin.trim());
  db.setSetting("presenterPinSalt", salt);
  db.setSetting("presenterPinHash", hash);
}

export function verifyPresenterPin(db: AppDb, pin: string): boolean {
  const salt = db.getSetting("presenterPinSalt");
  const hash = db.getSetting("presenterPinHash");
  if (!salt || !hash) {
    return false;
  }
  return verifyPin(pin.trim(), salt, hash);
}

export function hasPresenterPin(db: AppDb): boolean {
  return Boolean(db.getSetting("presenterPinHash"));
}
