import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "./env";
import { AppError } from "./errors";
import { randomToken, sha256 } from "./crypto";
import { db } from "./db";

/**
 * Object storage abstraction. "local" writes to ./storage (development only —
 * serverless platforms have ephemeral disks). "s3" targets any S3-compatible
 * provider via the AWS SDK.
 */
interface StorageDriver {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const localRoot = path.resolve(process.cwd(), "storage");

const localDriver: StorageDriver = {
  async put(key, body) {
    const file = path.join(localRoot, key);
    if (!file.startsWith(localRoot)) throw new Error("Invalid key");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  },
  async get(key) {
    const file = path.join(localRoot, key);
    if (!file.startsWith(localRoot)) throw new Error("Invalid key");
    return readFile(file);
  },
  async remove(key) {
    await unlink(path.join(localRoot, key)).catch(() => {});
  },
};

let s3Driver: StorageDriver | null = null;
async function getS3Driver(): Promise<StorageDriver> {
  if (s3Driver) return s3Driver;
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = await import("@aws-sdk/client-s3");
  if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
    throw new AppError("File storage is not configured (S3_BUCKET and credentials are required).", "UNAVAILABLE");
  }
  const client = new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: Boolean(env.S3_ENDPOINT),
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  const Bucket = env.S3_BUCKET;
  s3Driver = {
    async put(Key, Body, ContentType) {
      await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },
    async get(Key) {
      const res = await client.send(new GetObjectCommand({ Bucket, Key }));
      return Buffer.from(await res.Body!.transformToByteArray());
    },
    async remove(Key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }));
    },
  };
  return s3Driver;
}

async function driver(): Promise<StorageDriver> {
  return env.STORAGE_DRIVER === "s3" ? getS3Driver() : localDriver;
}

/** Allowed upload types → canonical extensions. Anything else is rejected. */
export const ALLOWED_TYPES: Record<string, string[]> = {
  "application/pdf": ["pdf"],
  "application/msword": ["doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.ms-powerpoint": ["ppt"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["pptx"],
  "application/vnd.ms-excel": ["xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.oasis.opendocument.text": ["odt"],
  "application/vnd.oasis.opendocument.presentation": ["odp"],
  "application/epub+zip": ["epub"],
  "text/plain": ["txt"],
  "text/markdown": ["md"],
  "text/csv": ["csv"],
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/gif": ["gif"],
  "image/webp": ["webp"],
  "video/mp4": ["mp4"],
  "video/webm": ["webm"],
  "audio/mpeg": ["mp3"],
  "audio/wav": ["wav"],
  "audio/ogg": ["ogg"],
  "application/zip": ["zip"],
};

/** Magic-byte signatures for formats where the declared type is easy to spoof. */
function sniff(buf: Buffer): string | null {
  const hex = buf.subarray(0, 12).toString("hex");
  if (hex.startsWith("25504446")) return "pdf";
  if (hex.startsWith("89504e47")) return "png";
  if (hex.startsWith("ffd8ff")) return "jpeg";
  if (hex.startsWith("47494638")) return "gif";
  if (hex.startsWith("52494646") && buf.subarray(8, 12).toString() === "WEBP") return "webp";
  if (hex.startsWith("504b0304")) return "zip"; // docx/pptx/xlsx/epub/odt are zip containers
  if (hex.startsWith("d0cf11e0")) return "ole"; // legacy office
  if (hex.startsWith("4d5a")) return "exe";
  if (hex.startsWith("7f454c46")) return "elf";
  return null;
}

const ZIP_FAMILY = new Set(["docx", "pptx", "xlsx", "epub", "odt", "odp", "zip"]);

export function validateUpload(name: string, mimeType: string, buf: Buffer) {
  const max = env.MAX_UPLOAD_MB * 1024 * 1024;
  if (buf.length === 0) throw new AppError("The file is empty.");
  if (buf.length > max) throw new AppError(`Files can be at most ${env.MAX_UPLOAD_MB} MB.`);
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const allowedExts = ALLOWED_TYPES[mimeType];
  if (!allowedExts || !allowedExts.includes(ext)) throw new AppError(`"${name}" is not a supported file type.`);
  const sig = sniff(buf);
  if (sig === "exe" || sig === "elf") throw new AppError("Executable files are not allowed.");
  if (ext === "pdf" && sig !== "pdf") throw new AppError("This PDF appears to be invalid.");
  if (["png", "gif", "webp"].includes(ext) && sig !== ext) throw new AppError("This image appears to be invalid.");
  if ((ext === "jpg" || ext === "jpeg") && sig !== "jpeg") throw new AppError("This image appears to be invalid.");
  if (ZIP_FAMILY.has(ext) && sig !== "zip") throw new AppError("This document appears to be invalid.");
  if (["doc", "ppt", "xls"].includes(ext) && sig !== "ole") throw new AppError("This document appears to be invalid.");
}

/** Optional malware scanning hook (e.g. a ClamAV REST service). */
async function scan(buf: Buffer, name: string): Promise<"CLEAN" | "INFECTED" | "SKIPPED"> {
  if (!env.MALWARE_SCAN_URL) return "SKIPPED";
  try {
    const res = await fetch(env.MALWARE_SCAN_URL, {
      method: "POST",
      headers: { "content-type": "application/octet-stream", "x-filename": encodeURIComponent(name) },
      body: new Uint8Array(buf),
    });
    const json = (await res.json()) as { clean?: boolean };
    return json.clean ? "CLEAN" : "INFECTED";
  } catch (e) {
    console.error("[scan] failed", e);
    throw new AppError("The file could not be scanned. Please try again later.", "UNAVAILABLE");
  }
}

export async function storeUpload(opts: { ownerId: string; institutionId: string | null; name: string; mimeType: string; data: Buffer }) {
  validateUpload(opts.name, opts.mimeType, opts.data);
  const scanStatus = await scan(opts.data, opts.name);
  if (scanStatus === "INFECTED") throw new AppError("This file was flagged by the malware scanner and was not uploaded.");
  const ext = opts.name.split(".").pop()?.toLowerCase() ?? "bin";
  const key = `${opts.institutionId ?? "global"}/${new Date().toISOString().slice(0, 7)}/${randomToken(16)}.${ext}`;
  await (await driver()).put(key, opts.data, opts.mimeType);
  const extractedText = opts.mimeType.startsWith("text/") ? opts.data.toString("utf8").slice(0, 100_000) : null;
  return db.storedFile.create({
    data: {
      ownerId: opts.ownerId,
      institutionId: opts.institutionId,
      storageKey: key,
      originalName: opts.name.slice(0, 200),
      mimeType: opts.mimeType,
      size: opts.data.length,
      sha256: sha256(opts.data),
      scanStatus,
      extractedText,
    },
  });
}

export async function readStoredFile(key: string) {
  return (await driver()).get(key);
}

export async function removeStoredFile(key: string) {
  return (await driver()).remove(key);
}
