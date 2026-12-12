import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  PutBucketCorsCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import dotenv from 'dotenv';

dotenv.config();

export const B2_BUCKET_NAME = process.env.B2_BUCKET_NAME || '';
export const B2_ENDPOINT = process.env.B2_ENDPOINT || '';
export const B2_REGION = process.env.B2_REGION || 'us-east-005';
export const B2_KEY_ID = process.env.B2_KEY_ID || '';
export const B2_APPLICATION_KEY = process.env.B2_APPLICATION_KEY || '';

export const isB2Configured = (): boolean =>
  Boolean(B2_BUCKET_NAME && B2_ENDPOINT && B2_KEY_ID && B2_APPLICATION_KEY);

export const b2Client = new S3Client({
  endpoint: B2_ENDPOINT || 'https://s3.us-east-005.backblazeb2.com',
  region: B2_REGION,
  credentials: {
    accessKeyId: B2_KEY_ID,
    secretAccessKey: B2_APPLICATION_KEY,
  },
  forcePathStyle: true,
});

let corsEnsured = false;

export async function ensureB2Cors(): Promise<void> {
  if (corsEnsured || !isB2Configured()) return;
  try {
    await b2Client.send(
      new PutBucketCorsCommand({
        Bucket: B2_BUCKET_NAME,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedHeaders: ['*'],
              AllowedMethods: ['GET', 'PUT', 'POST', 'HEAD'],
              AllowedOrigins: ['*'],
              ExposeHeaders: ['ETag', 'Content-Length', 'Content-Range'],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      })
    );
    corsEnsured = true;
  } catch (err) {
    console.warn('[B2] PutBucketCors warning:', (err as Error).message);
  }
}

export async function getB2PresignedUploadUrl(
  key: string,
  contentType: string,
  expiresIn = 3600
): Promise<string> {
  await ensureB2Cors();
  const cmd = new PutObjectCommand({
    Bucket: B2_BUCKET_NAME,
    Key: key,
    ContentType: contentType || 'application/octet-stream',
  });
  return getSignedUrl(b2Client, cmd, { expiresIn });
}

export async function getB2PresignedDownloadUrl(
  key: string,
  fileName: string,
  contentType: string,
  inline: boolean,
  expiresIn = 3600
): Promise<string> {
  const safeName = encodeURIComponent(fileName || 'file');
  const disposition = inline
    ? 'inline'
    : `attachment; filename="${safeName}"; filename*=UTF-8''${safeName}`;

  const cmd = new GetObjectCommand({
    Bucket: B2_BUCKET_NAME,
    Key: key,
    ResponseContentDisposition: disposition,
    ResponseContentType: contentType || 'application/octet-stream',
  });
  return getSignedUrl(b2Client, cmd, { expiresIn });
}

export async function uploadBufferToB2(
  key: string,
  buffer: Buffer,
  contentType: string
): Promise<void> {
  await b2Client.send(
    new PutObjectCommand({
      Bucket: B2_BUCKET_NAME,
      Key: key,
      Body: buffer,
      ContentType: contentType || 'application/octet-stream',
    })
  );
}

export async function getB2ObjectStream(key: string) {
  const res = await b2Client.send(
    new GetObjectCommand({
      Bucket: B2_BUCKET_NAME,
      Key: key,
    })
  );
  return res.Body as any;
}

export async function deleteB2Object(key: string): Promise<void> {
  if (!key) return;
  await b2Client.send(
    new DeleteObjectCommand({
      Bucket: B2_BUCKET_NAME,
      Key: key,
    })
  );
}
